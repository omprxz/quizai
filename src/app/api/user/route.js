import connectDb from '@/lib/db';
import User from '@/models/user';
import { requireSessionUser } from '@/lib/authSession';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { updateProfileSchema } from '@/lib/validation';
import { verifyCsrfOrigin } from '@/lib/csrf';
import logger from '@/lib/logger';

export async function GET() {
  try {
    await connectDb();
    const sessionUser = await requireSessionUser();

    const userData = await User.findById(sessionUser.id)
      .select('name email image emailVerified xp level streak longestStreak badges leaderboardOptIn oauthAccounts createdAt')
      .lean();

    if (!userData) {
      return apiError('User not found', { status: 404, code: 'NOT_FOUND' });
    }

    return apiSuccess(
      {
        data: {
          ...userData,
          oauthProviders: (userData.oauthAccounts || []).map((a) => a.provider),
          oauthAccounts: undefined,
        },
      },
      { message: 'User data fetched' }
    );
  } catch (error) {
    return handleApiError(error, logger);
  }
}

export async function POST(req) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  try {
    await connectDb();
    const sessionUser = await requireSessionUser();
    const body = await req.json();
    const parsed = updateProfileSchema.parse(body);

    const updates = {};
    if (parsed.name !== undefined) updates.name = parsed.name;
    if (parsed.leaderboardOptIn !== undefined) updates.leaderboardOptIn = parsed.leaderboardOptIn;
    if (parsed.image !== undefined) updates.image = parsed.image;

    if (parsed.email !== undefined) {
      const existing = await User.findOne({
        email: parsed.email,
        _id: { $ne: sessionUser.id },
      })
        .select('_id')
        .lean();

      if (existing) {
        return apiError('That email is already associated with another account', {
          status: 409,
          code: 'EMAIL_IN_USE',
        });
      }
      updates.email = parsed.email;
    }

    const updated = await User.findByIdAndUpdate(
      sessionUser.id,
      { $set: updates },
      { new: true }
    )
      .select('name email image leaderboardOptIn')
      .lean();

    if (!updated) {
      return apiError('User not found', { status: 404, code: 'NOT_FOUND' });
    }

    return apiSuccess({ data: updated }, { message: 'Profile updated successfully' });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
