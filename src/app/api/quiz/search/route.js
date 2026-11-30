import connectDb from '@/lib/db';
import Quiz from '@/models/quiz';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { escapeRegex } from '@/lib/validation';
import logger from '@/lib/logger';

export async function GET(req) {
  try {
    await connectDb();
    const url = new URL(req.url);
    const rawTerm = (url.searchParams.get('term') || '').trim();
    const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(30, Math.max(1, parseInt(url.searchParams.get('limit') || '15', 10) || 15));

    if (rawTerm.length < 2 || rawTerm.length > 100) {
      return apiError('Search term must be between 2 and 100 characters', {
        status: 400,
        code: 'INVALID_SEARCH_TERM',
      });
    }

    const safeTerm = escapeRegex(rawTerm);
    const skip = (page - 1) * limit;

    const searchQuery = {
      visibility: 'public',
      $or: [
        { title: { $regex: safeTerm, $options: 'i' } },
        { description: { $regex: safeTerm, $options: 'i' } },
        { category: { $regex: safeTerm, $options: 'i' } },
        { level: { $regex: safeTerm, $options: 'i' } },
        { language: { $regex: safeTerm, $options: 'i' } },
        { type: { $regex: safeTerm, $options: 'i' } },
      ],
    };

    const [totalQuizzes, quizzes] = await Promise.all([
      Quiz.countDocuments(searchQuery),
      Quiz.find(searchQuery)
        .select('title description type level category duration language total_questions visibility createdAt')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    return apiSuccess({
      quizzes,
      total: totalQuizzes,
      page,
      limit,
      hasMore: skip + quizzes.length < totalQuizzes,
    });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
