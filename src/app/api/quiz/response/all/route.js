import mongoose from 'mongoose';
import connectDb from '@/lib/db';
import ResponseModel from '@/models/response';
import User from '@/models/user';
import Quiz from '@/models/quiz';
import { requireSessionUser } from '@/lib/authSession';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import logger from '@/lib/logger';

export async function GET(req) {
  try {
    const sessionUser = await requireSessionUser();
    await connectDb();

    const url = new URL(req.url);
    const filter = url.searchParams.get('filter');
    const quizid = url.searchParams.get('id');
    const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get('limit') || '50', 10) || 50));
    const skip = (page - 1) * limit;

    if (filter === 'quizid') {
      if (!quizid || !mongoose.isValidObjectId(quizid)) {
        return apiError('Invalid Quiz ID', { status: 400, code: 'INVALID_ID' });
      }

      const quiz = await Quiz.findById(quizid).select('_id userid title').lean();
      if (!quiz) {
        return apiError('Quiz not found', { status: 404, code: 'NOT_FOUND' });
      }

      if (String(quiz.userid) !== sessionUser.id) {
        return apiError('Only the quiz creator can view all participant responses', {
          status: 403,
          code: 'FORBIDDEN',
        });
      }

      const quizObjectId = new mongoose.Types.ObjectId(quizid);
      const [docs, total] = await Promise.all([
        ResponseModel.find({ quizid: quizObjectId })
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .select('_id username userid percentage passing_score timeTaken createdAt')
          .lean(),
        ResponseModel.countDocuments({ quizid: quizObjectId }),
      ]);

      // Batch lookup user names (no N+1 queries)
      const userIds = [...new Set(docs.map((d) => d.userid).filter(Boolean).map(String))];
      const users =
        userIds.length > 0
          ? await User.find({ _id: { $in: userIds } }).select('name').lean()
          : [];
      const userMap = new Map(users.map((u) => [String(u._id), u.name]));

      const responses = docs.map((r) => ({
        ...r,
        username: r.userid ? userMap.get(String(r.userid)) || r.username : r.username,
      }));

      return apiSuccess({
        data: {
          quizid,
          quizTitle: quiz.title,
          responses,
          total,
          page,
          limit,
          hasMore: skip + responses.length < total,
        },
      });
    }

    if (filter === 'user') {
      const userObjectId = new mongoose.Types.ObjectId(sessionUser.id);
      const [docs, total] = await Promise.all([
        ResponseModel.find({ userid: userObjectId })
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .select('_id quizid percentage passing_score timeTaken createdAt')
          .lean(),
        ResponseModel.countDocuments({ userid: userObjectId }),
      ]);

      const quizIds = [...new Set(docs.map((d) => d.quizid).filter(Boolean).map(String))];
      const quizzes =
        quizIds.length > 0
          ? await Quiz.find({ _id: { $in: quizIds } }).select('title').lean()
          : [];
      const quizMap = new Map(quizzes.map((q) => [String(q._id), q.title]));

      const responses = docs.map((r) => ({
        ...r,
        title: quizMap.get(String(r.quizid)) || 'Deleted Quiz',
      }));

      return apiSuccess({
        data: {
          responses,
          total,
          page,
          limit,
          hasMore: skip + responses.length < total,
        },
      });
    }

    return apiError('Invalid filter parameter. Use "quizid" or "user".', {
      status: 400,
      code: 'INVALID_FILTER',
    });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
