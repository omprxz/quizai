import connectDb from '@/lib/db';
import User from '@/models/user';
import Otp from '@/models/otp';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { resetRequestSchema } from '@/lib/validation';
import { generateOpaqueToken } from '@/lib/tokens';
import { sendMail } from '@/lib/mailer';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { verifyCsrfOrigin } from '@/lib/csrf';
import { getRequestOrigin } from '@/lib/env';
import logger from '@/lib/logger';

export async function POST(req) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  try {
    const ip = getClientIp(req);
    const rl = await checkRateLimit({ key: `resend-verify:${ip}`, limit: 5, windowSec: 60 * 15 });
    if (!rl.allowed) {
      return apiError('Too many requests. Please wait before requesting another link.', {
        status: 429,
        code: 'RATE_LIMITED',
      });
    }

    const body = await req.json();
    const { email } = resetRequestSchema.parse(body);

    await connectDb();
    const user = await User.findOne({ email }).select('_id name emailVerified');

    let devVerificationToken;
    if (user && !user.emailVerified) {
      const { raw, hash } = generateOpaqueToken(32);
      await Otp.deleteMany({ email, purpose: 'verify_email' });
      await Otp.create({
        email,
        tokenHash: hash,
        purpose: 'verify_email',
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      });

      const baseUrl = getRequestOrigin(req);
      const verifyUrl = `${baseUrl}/verify-email?token=${encodeURIComponent(
        raw
      )}&email=${encodeURIComponent(email)}`;

      await sendMail({
        to: email,
        subject: 'Verify your QuizAI email address',
        text: `Verify your QuizAI account here: ${verifyUrl}`,
        html: `<p>Click <a href="${verifyUrl}">here</a> to verify your QuizAI email address. This link expires in 24 hours.</p>`,
      });

      if (process.env.NODE_ENV === 'test') {
        devVerificationToken = raw;
      }
    }

    return apiSuccess(
      { ...(devVerificationToken ? { devVerificationToken } : {}) },
      { message: 'If an unverified account exists for that email, a verification link has been sent.' }
    );
  } catch (error) {
    return handleApiError(error, logger);
  }
}
