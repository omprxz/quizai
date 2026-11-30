import mongoose from 'mongoose';
import connectDb from '@/lib/db';
import ResponseModel from '@/models/response';
import Quiz from '@/models/quiz';
import { getSessionUser } from '@/lib/authSession';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { extractUserAiKeys, generateStudyCoachWithAi } from '@/lib/ai';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { verifyCsrfOrigin } from '@/lib/csrf';
import logger from '@/lib/logger';

export const maxDuration = 60;

export async function POST(req, context) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  try {
    await connectDb();
    const { id } = await context.params;

    if (!id || !mongoose.isValidObjectId(id)) {
      return apiError('Invalid response ID', { status: 400, code: 'INVALID_ID' });
    }

    const responseDoc = await ResponseModel.findById(id);
    if (!responseDoc) {
      return apiError('Response not found', { status: 404, code: 'NOT_FOUND' });
    }

    const quiz = await Quiz.findById(responseDoc.quizid)
      .select('userid title visibility language')
      .lean();

    const sessionUser = await getSessionUser();
    const isResponder = Boolean(
      sessionUser && responseDoc.userid && String(responseDoc.userid) === sessionUser.id
    );
    const isQuizOwner = Boolean(
      sessionUser && quiz && String(quiz.userid) === sessionUser.id
    );

    if (responseDoc.userid && !isResponder && !isQuizOwner) {
      return apiError('Forbidden', { status: sessionUser ? 403 : 401, code: 'FORBIDDEN' });
    }

    const url = new URL(req.url);
    const forceRefresh = url.searchParams.get('refresh') === 'true';

    if (responseDoc.coachAnalysis?.generatedAt && !forceRefresh) {
      return apiSuccess({ analysis: responseDoc.coachAnalysis, cached: true });
    }

    const ip = getClientIp(req);
    const rl = await checkRateLimit({
      key: `ai-coach:${sessionUser?.id || ip}`,
      limit: 15,
      windowSec: 3600,
    });
    if (!rl.allowed) {
      return apiError('Study Coach rate limit reached. Please wait a bit.', {
        status: 429,
        code: 'RATE_LIMITED',
      });
    }

    const wrongQuestions = (responseDoc.questions || [])
      .filter((q) => q.result === 'wrong' || q.result === 'skipped' || q.result === 'partial')
      .slice(0, 15)
      .map((q) => ({
        questionId: String(q._id),
        question_text: q.question_text,
        question_type: q.question_type,
        topic: q.topic || 'General',
        user_selected: q.selected_answers,
        correct_answers: q.correct_answers,
        reason: q.reason || '',
      }));

    if (wrongQuestions.length === 0) {
      const perfectAnalysis = {
        summary: 'Outstanding work! You answered every question correctly with zero weak spots detected.',
        weakTopics: [],
        explanations: [],
        generatedAt: new Date(),
        model: 'rule-based',
      };
      responseDoc.coachAnalysis = perfectAnalysis;
      await responseDoc.save();
      return apiSuccess({ analysis: perfectAnalysis });
    }

    const { analysis, meta } = await generateStudyCoachWithAi({
      quizTitle: quiz?.title || 'Quiz',
      language: quiz?.language || 'English',
      wrongQuestions,
      userKeys: extractUserAiKeys(req),
    });

    responseDoc.coachAnalysis = {
      ...analysis,
      generatedAt: new Date(),
      model: `${meta.provider}:${meta.model}`,
    };
    await responseDoc.save();

    return apiSuccess({ analysis: responseDoc.coachAnalysis, cached: false });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
