import mongoose from 'mongoose';
import { z } from 'zod';
import connectDb from '@/lib/db';
import ResponseModel from '@/models/response';
import Quiz from '@/models/quiz';
import { requireSessionUser } from '@/lib/authSession';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { extractUserAiKeys, generateQuizWithAi } from '@/lib/ai';
import { checkRateLimit } from '@/lib/rateLimit';
import { verifyCsrfOrigin } from '@/lib/csrf';
import logger from '@/lib/logger';

export const maxDuration = 60;

const revisionSchema = z.object({
  responseId: z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid response ID'),
  total_questions: z.coerce.number().int().min(1).max(15).optional().default(5),
});

export async function POST(req) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  try {
    const sessionUser = await requireSessionUser();
    const rl = await checkRateLimit({
      key: `ai-daily:${sessionUser.id}`,
      limit: 25,
      windowSec: 86400,
    });
    if (!rl.allowed) {
      return apiError('Daily AI generation quota reached.', {
        status: 429,
        code: 'DAILY_QUOTA_EXCEEDED',
      });
    }

    await connectDb();
    const body = await req.json();
    const { responseId, total_questions } = revisionSchema.parse(body);

    const responseDoc = await ResponseModel.findById(responseId).lean();
    if (!responseDoc) {
      return apiError('Response not found', { status: 404, code: 'NOT_FOUND' });
    }
    if (responseDoc.userid && String(responseDoc.userid) !== sessionUser.id) {
      return apiError('Forbidden', { status: 403, code: 'FORBIDDEN' });
    }

    const parentQuiz = await Quiz.findById(responseDoc.quizid)
      .select('title category level language')
      .lean();

    const missed = (responseDoc.questions || []).filter(
      (q) => q.result === 'wrong' || q.result === 'skipped' || q.result === 'partial'
    );

    const weakTopics = [
      ...new Set([
        ...(responseDoc.coachAnalysis?.weakTopics || []),
        ...missed.map((m) => m.topic).filter(Boolean),
      ]),
    ];

    const missedText = missed
      .slice(0, 10)
      .map((m) => m.question_text)
      .join(' | ');

    const description = `Targeted revision quiz focusing ONLY on weak areas from "${
      parentQuiz?.title || 'previous quiz'
    }". Weak topics: ${weakTopics.join(', ') || 'missed concepts'}. Missed questions to reinforce with fresh variations: ${missedText}`;

    const count = Math.min(total_questions, Math.max(3, missed.length || 3));

    const { quiz: generatedQuiz, meta } = await generateQuizWithAi({
      title: `Revision: ${parentQuiz?.title || 'Weak Areas'}`.slice(0, 240),
      description: description.slice(0, 4800),
      total_questions: count,
      level: parentQuiz?.level || 'Medium',
      type: ['single_correct', 'multi_correct'],
      category: parentQuiz?.category || 'general_knowledge',
      language: parentQuiz?.language || 'English',
      files: [],
      userKeys: extractUserAiKeys(req),
    });

    const saved = await Quiz.create({
      userid: sessionUser.id,
      title: `Revision: ${parentQuiz?.title || generatedQuiz.meta.title}`.slice(0, 240),
      category: parentQuiz?.category || generatedQuiz.meta.category || 'general_knowledge',
      description: generatedQuiz.meta.description || description.slice(0, 1000),
      total_questions: generatedQuiz.questions.length,
      visibility: 'private',
      level: parentQuiz?.level || 'Medium',
      type: [...new Set(generatedQuiz.questions.map((q) => q.question_type))],
      language: parentQuiz?.language || 'English',
      shuffle_question: false,
      shuffle_option: false,
      theme: 'quizai',
      aiMeta: {
        provider: meta.provider,
        model: meta.model,
        attempts: meta.attempts.length,
      },
      questions: generatedQuiz.questions,
    });

    return apiSuccess(
      { quizId: saved._id.toString() },
      { message: 'Revision quiz created!', status: 201 }
    );
  } catch (error) {
    return handleApiError(error, logger);
  }
}
