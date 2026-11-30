import mongoose from 'mongoose';
import connectDb from '@/lib/db';
import User from '@/models/user';
import Quiz from '@/models/quiz';
import ResponseModel from '@/models/response';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import logger from '@/lib/logger';

export async function GET(req, context) {
  try {
    await connectDb();
    const { id } = await context.params;

    if (!id || !mongoose.isValidObjectId(id)) {
      return apiError('Invalid user ID', { status: 400, code: 'INVALID_ID' });
    }

    const url = new URL(req.url);
    const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(url.searchParams.get('limit') || '20', 10) || 20));
    const skip = (page - 1) * limit;

    // Never expose PII (email) on public profiles
    const user = await User.findById(id)
      .select('name image level xp streak badges createdAt')
      .lean();

    if (!user) {
      return apiError('User not found', { status: 404, code: 'NOT_FOUND' });
    }

    const userObjectId = new mongoose.Types.ObjectId(id);

    const [quizzes, responses] = await Promise.all([
      Quiz.find({ userid: userObjectId, visibility: 'public' })
        .select('_id title description category level language total_questions duration passing_score createdAt')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      ResponseModel.aggregate([
        { $match: { userid: userObjectId } },
        {
          $lookup: {
            from: 'quizzes',
            localField: 'quizid',
            foreignField: '_id',
            as: 'quizDetails',
          },
        },
        { $unwind: { path: '$quizDetails', preserveNullAndEmptyArrays: false } },
        { $match: { 'quizDetails.visibility': 'public' } },
        {
          $project: {
            _id: 1,
            quizid: 1,
            correct: 1,
            wrong: 1,
            notAttempted: 1,
            total_questions: 1,
            percentage: 1,
            passing_score: 1,
            timeTaken: 1,
            createdAt: 1,
            title: '$quizDetails.title',
            quizVisibility: '$quizDetails.visibility',
          },
        },
        { $sort: { createdAt: -1 } },
        { $skip: skip },
        { $limit: limit },
      ]),
    ]);

    const totalQuizzes = await Quiz.countDocuments({
      userid: userObjectId,
      visibility: 'public',
    });
    const totalResponses = responses.length;

    const passedResponses = responses.filter((r) =>
      r.passing_score !== null ? r.percentage >= r.passing_score : r.percentage >= 50
    ).length;
    const failedResponses = totalResponses - passedResponses;
    const passedPercentage = totalResponses > 0 ? (passedResponses / totalResponses) * 100 : 0;
    const failedPercentage = totalResponses > 0 ? (failedResponses / totalResponses) * 100 : 0;
    const avgScore =
      totalResponses > 0
        ? responses.reduce((sum, r) => sum + (r.percentage || 0), 0) / totalResponses
        : 0;

    return apiSuccess({
      data: {
        user,
        quizzes,
        responses,
        stats: {
          totalQuizzes,
          totalResponses,
          passedResponses,
          failedResponses,
          passedPercentage,
          failedPercentage,
          avgScore,
        },
      },
    });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
