import mongoose from 'mongoose';
import connectDb from '@/lib/db';
import Quiz from '@/models/quiz';
import { requireSessionUser } from '@/lib/authSession';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import logger from '@/lib/logger';

export async function GET(req) {
  try {
    const sessionUser = await requireSessionUser();
    await connectDb();

    const { searchParams } = new URL(req.url);
    const quizId = searchParams.get('quizId');

    if (!quizId || !mongoose.isValidObjectId(quizId)) {
      return apiError('Valid Quiz ID is required', { status: 400, code: 'INVALID_ID' });
    }

    const quiz = await Quiz.findById(quizId).select('userid questions').lean();
    if (!quiz) {
      return apiError('Quiz not found', { status: 404, code: 'NOT_FOUND' });
    }

    if (String(quiz.userid) !== sessionUser.id) {
      return apiError('Forbidden', { status: 403, code: 'FORBIDDEN' });
    }

    const questions = (quiz.questions || []).map((q) => ({
      _id: q._id,
      correct_answers: q.correct_answers,
    }));

    return apiSuccess({ questions });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
