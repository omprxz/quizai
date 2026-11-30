import connectDb from '@/lib/db';
import Otp from '@/models/otp';
import User from '@/models/user';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { resetRequestSchema } from '@/lib/validation';
import { generateNumericOtp } from '@/lib/tokens';
import { sendMail } from '@/lib/mailer';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { verifyCsrfOrigin } from '@/lib/csrf';
import logger from '@/lib/logger';

export async function POST(req) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  try {
    const ip = getClientIp(req);
    const rl = await checkRateLimit({ key: `reset-otp:${ip}`, limit: 5, windowSec: 60 * 15 });
    if (!rl.allowed) {
      return apiError('Too many reset requests. Please try again later.', {
        status: 429,
        code: 'RATE_LIMITED',
      });
    }

    const body = await req.json();
    const { email } = resetRequestSchema.parse(body);

    await connectDb();
    const user = await User.findOne({ email }).select('_id');

    let devOtp;
    if (user) {
      const { raw, hash } = generateNumericOtp(6);
      await Otp.deleteMany({ email, purpose: 'reset_password' });
      await Otp.create({
        email,
        tokenHash: hash,
        purpose: 'reset_password',
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      });

      await sendMail({
        to: email,
        subject: 'QuizAI Password Reset Code',
        text: `Your QuizAI password reset code is: ${raw}. It expires in 15 minutes.`,
        html: `<p>Your QuizAI password reset code is: <strong>${raw}</strong></p><p>This code expires in 15 minutes and can only be used once.</p>`,
      });

      if (process.env.NODE_ENV === 'test') {
        devOtp = raw;
      }
    }

    // Generic response prevents account enumeration
    return apiSuccess(
      { ...(devOtp ? { devOtp } : {}) },
      { message: 'If an account exists for that email, a reset code has been sent.' }
    );
  } catch (error) {
    return handleApiError(error, logger);
  }
}
