import mongoose from 'mongoose';
import { z } from 'zod';
import connectDb from '@/lib/db';
import Flashcard from '@/models/flashcard';
import User from '@/models/user';
import { requireSessionUser } from '@/lib/authSession';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { calculateLevelFromXp, computeSm2Update } from '@/lib/gamification';
import { verifyCsrfOrigin } from '@/lib/csrf';
import logger from '@/lib/logger';

const reviewSchema = z.object({
  quality: z.coerce.number().int().min(0).max(5),
});

export async function POST(req, context) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  try {
    const sessionUser = await requireSessionUser();
    await connectDb();
    const { id } = await context.params;

    if (!id || !mongoose.isValidObjectId(id)) {
      return apiError('Invalid flashcard ID', { status: 400, code: 'INVALID_ID' });
    }

    const body = await req.json();
    const { quality } = reviewSchema.parse(body);

    const card = await Flashcard.findById(id);
    if (!card) {
      return apiError('Flashcard not found', { status: 404, code: 'NOT_FOUND' });
    }
    if (String(card.userid) !== sessionUser.id) {
      return apiError('Forbidden', { status: 403, code: 'FORBIDDEN' });
    }

    const updated = computeSm2Update(
      {
        repetitions: card.repetitions,
        intervalDays: card.intervalDays,
        easeFactor: card.easeFactor,
      },
      quality
    );

    card.repetitions = updated.repetitions;
    card.intervalDays = updated.intervalDays;
    card.easeFactor = updated.easeFactor;
    card.nextReviewAt = updated.nextReviewAt;
    card.lastReviewedAt = new Date();
    await card.save();

    // Small XP reward for reviewing due flashcards
    const user = await User.findById(sessionUser.id);
    if (user) {
      user.xp = (user.xp || 0) + 5;
      user.level = calculateLevelFromXp(user.xp);
      await user.save();
    }

    return apiSuccess({ card }, { message: 'Review recorded' });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
