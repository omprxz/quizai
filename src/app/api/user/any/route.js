import mongoose from 'mongoose';
import connectDb from '@/lib/db';
import User from '@/models/user';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import logger from '@/lib/logger';

export async function GET(req) {
  try {
    await connectDb();
    const url = new URL(req.url);
    const id = url.searchParams.get('id');

    if (!id || !mongoose.isValidObjectId(id)) {
      return apiError('Invalid user ID', { status: 400, code: 'INVALID_ID' });
    }

    // Never expose email on unauthenticated lookup
    const userData = await User.findById(id)
      .select('name image level xp createdAt')
      .lean();

    if (!userData) {
      return apiSuccess(
        {
          data: {
            name: 'QuizAI Creator',
            image: null,
            createdAt: null,
          },
        },
        { message: 'User not found' }
      );
    }

    return apiSuccess({ data: userData }, { message: 'User data fetched' });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
