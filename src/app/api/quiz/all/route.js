import mongoose from 'mongoose';
import connectDb from '@/lib/db';
import Quiz from '@/models/quiz';
import ResponseModel from '@/models/response';
import { requireSessionUser } from '@/lib/authSession';
import { apiSuccess, handleApiError } from '@/lib/errors';
import logger from '@/lib/logger';

export async function GET(req) {
  try {
    const sessionUser = await requireSessionUser();
    await connectDb();

    const url = new URL(req.url);
    const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(url.searchParams.get('limit') || '24', 10) || 24));
    const skip = (page - 1) * limit;

    const userObjectId = new mongoose.Types.ObjectId(sessionUser.id);
    const [quizzes, total] = await Promise.all([
      Quiz.find({ userid: userObjectId })
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('-questions')
        .lean(),
      Quiz.countDocuments({ userid: userObjectId }),
    ]);

    if (quizzes.length === 0) {
      return apiSuccess(
        { quizzes: [], total: 0, page, limit, hasMore: false },
        { message: 'No quizzes found' }
      );
    }

    // Single aggregation avoids N+1 Response.countDocuments calls
    const quizIds = quizzes.map((q) => q._id);
    const counts = await ResponseModel.aggregate([
      { $match: { quizid: { $in: quizIds } } },
      { $group: { _id: '$quizid', count: { $sum: 1 } } },
    ]);
    const countMap = new Map(counts.map((c) => [String(c._id), c.count]));

    const enriched = quizzes.map((q) => ({
      ...q,
      response_count: countMap.get(String(q._id)) || 0,
    }));

    return apiSuccess({
      quizzes: enriched,
      total,
      page,
      limit,
      hasMore: skip + enriched.length < total,
    });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
