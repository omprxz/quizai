import mongoose from 'mongoose';
import connectDb from '@/lib/db';
import Flashcard from '@/models/flashcard';
import { requireSessionUser } from '@/lib/authSession';
import { apiSuccess, handleApiError } from '@/lib/errors';
import logger from '@/lib/logger';

export async function GET(req) {
  try {
    const sessionUser = await requireSessionUser();
    await connectDb();

    const url = new URL(req.url);
    const dueOnly = url.searchParams.get('due') === 'true';
    const userObjectId = new mongoose.Types.ObjectId(sessionUser.id);
    const now = new Date();

    const query = {
      userid: userObjectId,
      ...(dueOnly ? { nextReviewAt: { $lte: now } } : {}),
    };

    const [cards, dueCount, totalCount] = await Promise.all([
      Flashcard.find(query).sort({ nextReviewAt: 1 }).limit(100).lean(),
      Flashcard.countDocuments({ userid: userObjectId, nextReviewAt: { $lte: now } }),
      Flashcard.countDocuments({ userid: userObjectId }),
    ]);

    return apiSuccess({
      cards,
      dueCount,
      totalCount,
    });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
