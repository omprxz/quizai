import connectDb from '@/lib/db';
import User from '@/models/user';
import Quiz from '@/models/quiz';
import ResponseModel from '@/models/response';
import Flashcard from '@/models/flashcard';
import { requireSessionUser } from '@/lib/authSession';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { verifyCsrfOrigin } from '@/lib/csrf';
import { cookies } from 'next/headers';
import logger from '@/lib/logger';

export async function DELETE(req) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  try {
    await connectDb();
    const sessionUser = await requireSessionUser();

    const result = await User.deleteOne({ _id: sessionUser.id });
    if (result.deletedCount === 0) {
      return apiError('User not found', { status: 404, code: 'NOT_FOUND' });
    }

    // Cascade delete user's quizzes, responses, and flashcards
    await Promise.all([
      Quiz.deleteMany({ userid: sessionUser.id }),
      ResponseModel.deleteMany({ userid: sessionUser.id }),
      Flashcard.deleteMany({ userid: sessionUser.id }),
    ]);

    const cookieStore = await cookies();
    for (const name of [
      'token',
      'authjs.session-token',
      '__Secure-authjs.session-token',
      'next-auth.session-token',
      '__Secure-next-auth.session-token',
    ]) {
      cookieStore.set(name, '', { maxAge: 0, path: '/' });
    }

    return apiSuccess({}, { message: 'Account deleted successfully' });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
