import mongoose from 'mongoose';
import { z } from 'zod';
import connectDb from '@/lib/db';
import Quiz from '@/models/quiz';
import { requireSessionUser } from '@/lib/authSession';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { verifyCsrfOrigin } from '@/lib/csrf';
import logger from '@/lib/logger';

const visibilitySchema = z.object({
  id: z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid Quiz ID'),
  visibility: z.enum(['public', 'private']),
});

export async function PATCH(req) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  try {
    const sessionUser = await requireSessionUser();
    await connectDb();

    const body = await req.json();
    const { id, visibility } = visibilitySchema.parse(body);

    const quiz = await Quiz.findById(id);
    if (!quiz) {
      return apiError('Quiz not found', { status: 404, code: 'NOT_FOUND' });
    }

    if (String(quiz.userid) !== sessionUser.id) {
      return apiError('You do not have access to this quiz', {
        status: 403,
        code: 'FORBIDDEN',
      });
    }

    quiz.visibility = visibility;
    await quiz.save();

    return apiSuccess({ visibility }, { message: `Quiz visibility updated to ${visibility}` });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
