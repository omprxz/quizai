import mongoose from 'mongoose';
import { z } from 'zod';
import connectDb from '@/lib/db';
import ResponseModel from '@/models/response';
import Quiz from '@/models/quiz';
import { requireSessionUser } from '@/lib/authSession';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { verifyCsrfOrigin } from '@/lib/csrf';
import logger from '@/lib/logger';

const gradeOverrideSchema = z.object({
  questionId: z.string().min(1),
  teacherScore: z.coerce.number().min(0).max(10),
});

export async function PATCH(req, context) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  try {
    const sessionUser = await requireSessionUser();
    await connectDb();

    const { id } = await context.params;
    if (!id || !mongoose.isValidObjectId(id)) {
      return apiError('Invalid response ID', { status: 400, code: 'INVALID_ID' });
    }

    const body = await req.json();
    const { questionId, teacherScore } = gradeOverrideSchema.parse(body);

    const responseDoc = await ResponseModel.findById(id);
    if (!responseDoc) {
      return apiError('Response not found', { status: 404, code: 'NOT_FOUND' });
    }

    const quiz = await Quiz.findById(responseDoc.quizid).select('userid').lean();
    if (!quiz || String(quiz.userid) !== sessionUser.id) {
      return apiError('Only the quiz creator can override subjective scores', {
        status: 403,
        code: 'FORBIDDEN',
      });
    }

    const targetQ = responseDoc.questions.find((q) => String(q._id) === questionId);
    if (!targetQ) {
      return apiError('Question not found in response', { status: 404, code: 'NOT_FOUND' });
    }
    if (targetQ.question_type !== 'subjective') {
      return apiError('Score override applies only to subjective questions', {
        status: 400,
        code: 'INVALID_QUESTION_TYPE',
      });
    }

    targetQ.teacherScore = teacherScore;
    targetQ.finalScore = teacherScore;
    targetQ.gradedBy = 'teacher';
    targetQ.result = teacherScore >= 7 ? 'correct' : teacherScore >= 4 ? 'partial' : 'wrong';

    // Recompute totals and percentage
    let correct = 0;
    let wrong = 0;
    let notAttempted = 0;
    let earnedPoints = 0;

    for (const q of responseDoc.questions) {
      if (q.result === 'skipped') {
        notAttempted++;
      } else if (q.question_type === 'subjective') {
        const s = q.finalScore ?? q.aiScore ?? (q.result === 'correct' ? 10 : 0);
        earnedPoints += s / 10;
        if (q.result === 'correct') correct++;
        else wrong++;
      } else if (q.result === 'correct') {
        correct++;
        earnedPoints += 1;
      } else {
        wrong++;
      }
    }

    responseDoc.correct = correct;
    responseDoc.wrong = wrong;
    responseDoc.notAttempted = notAttempted;
    responseDoc.percentage = Number(
      ((earnedPoints / (responseDoc.questions.length || 1)) * 100).toFixed(2)
    );

    await responseDoc.save();

    return apiSuccess(
      {
        question: targetQ,
        totals: {
          correct: responseDoc.correct,
          wrong: responseDoc.wrong,
          notAttempted: responseDoc.notAttempted,
          percentage: responseDoc.percentage,
        },
      },
      { message: 'Score overridden successfully' }
    );
  } catch (error) {
    return handleApiError(error, logger);
  }
}
