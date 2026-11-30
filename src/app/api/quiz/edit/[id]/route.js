import mongoose from 'mongoose';
import connectDb from '@/lib/db';
import Quiz from '@/models/quiz';
import { requireSessionUser } from '@/lib/authSession';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { quizUpdateSchema } from '@/lib/validation';
import { verifyCsrfOrigin } from '@/lib/csrf';
import logger from '@/lib/logger';

export async function GET(req, context) {
  try {
    const sessionUser = await requireSessionUser();
    await connectDb();
    const { id } = await context.params;

    if (!id || !mongoose.isValidObjectId(id)) {
      return apiError('Invalid Quiz ID', { status: 400, code: 'INVALID_ID' });
    }

    const quiz = await Quiz.findById(id).lean();
    if (!quiz) {
      return apiError('Quiz not found', { status: 404, code: 'NOT_FOUND' });
    }

    if (String(quiz.userid) !== sessionUser.id) {
      return apiError('You do not have permission to edit this quiz', {
        status: 403,
        code: 'FORBIDDEN',
      });
    }

    return apiSuccess({ quiz }, { message: 'Quiz loaded' });
  } catch (error) {
    return handleApiError(error, logger);
  }
}

export async function PUT(req, context) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  try {
    const sessionUser = await requireSessionUser();
    await connectDb();
    const { id } = await context.params;

    if (!id || !mongoose.isValidObjectId(id)) {
      return apiError('Invalid Quiz ID', { status: 400, code: 'INVALID_ID' });
    }

    const existing = await Quiz.findById(id).select('_id userid').lean();
    if (!existing) {
      return apiError('Quiz not found', { status: 404, code: 'NOT_FOUND' });
    }
    if (String(existing.userid) !== sessionUser.id) {
      return apiError('You do not have permission to edit this quiz', {
        status: 403,
        code: 'FORBIDDEN',
      });
    }

    const rawBody = await req.json();
    const parsed = quizUpdateSchema.parse(rawBody);

    const sanitizedQuestions = parsed.questions.map((q) => {
      const cleanQ = {
        ...(q._id && mongoose.isValidObjectId(q._id) ? { _id: q._id } : {}),
        question_type: q.question_type,
        question_text: q.question_text,
        reason: q.reason || '',
        topic: q.topic || '',
        rubric: q.rubric || '',
      };

      if (q.question_type === 'subjective') {
        cleanQ.options = [];
        cleanQ.correct_answers = [String(q.correct_answers?.[0] ?? '')];
      } else {
        cleanQ.options = (q.options || []).map((opt) => ({
          ...(opt._id && mongoose.isValidObjectId(opt._id) ? { _id: opt._id } : {}),
          id: opt.id,
          text: opt.text,
        }));
        cleanQ.correct_answers = (q.correct_answers || []).map((a) => Number(a));
      }
      return cleanQ;
    });

    const uniqueTypes = [...new Set(sanitizedQuestions.map((q) => q.question_type))];

    const updated = await Quiz.findByIdAndUpdate(
      id,
      {
        $set: {
          title: parsed.title,
          description: parsed.description,
          visibility: parsed.visibility,
          level: parsed.level,
          category: parsed.category || 'general_knowledge',
          duration: parsed.duration ?? null,
          passing_score: parsed.passing_score ?? null,
          language: parsed.language,
          shuffle_question: parsed.shuffle_question,
          shuffle_option: parsed.shuffle_option,
          theme: parsed.theme,
          total_questions: sanitizedQuestions.length,
          type: uniqueTypes,
          questions: sanitizedQuestions,
        },
      },
      { new: true, runValidators: true }
    ).lean();

    return apiSuccess({ quiz: updated }, { message: 'Quiz updated successfully' });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
