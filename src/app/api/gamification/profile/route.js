import mongoose from 'mongoose';
import connectDb from '@/lib/db';
import User from '@/models/user';
import Flashcard from '@/models/flashcard';
import { requireSessionUser } from '@/lib/authSession';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import logger from '@/lib/logger';

export async function GET() {
  try {
    const sessionUser = await requireSessionUser();
    await connectDb();

    const userObjectId = new mongoose.Types.ObjectId(sessionUser.id);
    const [user, dueCount, totalCards] = await Promise.all([
      User.findById(userObjectId)
        .select('name image xp level streak longestStreak badges leaderboardOptIn')
        .lean(),
      Flashcard.countDocuments({
        userid: userObjectId,
        nextReviewAt: { $lte: new Date() },
      }),
      Flashcard.countDocuments({ userid: userObjectId }),
    ]);

    if (!user) {
      return apiError('User not found', { status: 404, code: 'NOT_FOUND' });
    }

    return apiSuccess({
      profile: {
        ...user,
        dueFlashcardsCount: dueCount,
        totalFlashcardsCount: totalCards,
      },
    });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
