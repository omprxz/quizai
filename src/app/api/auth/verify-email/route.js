import { z } from 'zod';
import connectDb from '@/lib/db';
import User from '@/models/user';
import Otp from '@/models/otp';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { emailSchema } from '@/lib/validation';
import { timingSafeHashEquals } from '@/lib/tokens';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { verifyCsrfOrigin } from '@/lib/csrf';
import logger from '@/lib/logger';

const verifySchema = z.object({
  email: emailSchema,
  token: z.string().trim().min(10, 'Invalid verification token').max(256),
});

export async function POST(req) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  try {
    const ip = getClientIp(req);
    const rl = await checkRateLimit({ key: `verify-email:${ip}`, limit: 15, windowSec: 60 * 15 });
    if (!rl.allowed) {
      return apiError('Too many verification attempts. Please try again later.', {
        status: 429,
        code: 'RATE_LIMITED',
      });
    }

    const body = await req.json();
    const { email, token } = verifySchema.parse(body);

    await connectDb();
    const record = await Otp.findOne({
      email,
      purpose: 'verify_email',
      usedAt: null,
      expiresAt: { $gt: new Date() },
    }).sort({ createdAt: -1 });

    if (!record || record.attempts >= 5) {
      return apiError('Verification link is invalid or has expired.', {
        status: 400,
        code: 'INVALID_OR_EXPIRED_TOKEN',
      });
    }

    const matches = timingSafeHashEquals(token, record.tokenHash);
    if (!matches) {
      record.attempts += 1;
      await record.save();
      return apiError('Verification link is invalid or has expired.', {
        status: 400,
        code: 'INVALID_OR_EXPIRED_TOKEN',
      });
    }

    record.usedAt = new Date();
    await record.save();

    await User.updateOne(
      { email, emailVerified: null },
      { $set: { emailVerified: new Date() } }
    );

    return apiSuccess({}, { message: 'Email verified successfully. You can now sign in.' });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
