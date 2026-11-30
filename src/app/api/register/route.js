import bcrypt from 'bcryptjs';
import connectDb from '@/lib/db';
import User from '@/models/user';
import Otp from '@/models/otp';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { registerSchema } from '@/lib/validation';
import { assertStrongPassword } from '@/lib/password';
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
    const rl = await checkRateLimit({ key: `register:${ip}`, limit: 10, windowSec: 60 * 15 });
    if (!rl.allowed) {
      return apiError('Too many registration attempts. Please try again later.', {
        status: 429,
        code: 'RATE_LIMITED',
      });
    }

    const body = await req.json();
    const { name, email, password } = registerSchema.parse(body);

    const strength = assertStrongPassword(password);
    if (!strength.ok) {
      return apiError(strength.message, {
        status: 400,
        code: 'WEAK_PASSWORD',
      });
    }

    await connectDb();
    const requireVerification = process.env.REQUIRE_EMAIL_VERIFICATION !== 'false';
    const existingUser = await User.findOne({ email }).select('_id');
    if (existingUser) {
      // Generic response avoids enumerating whether an email is registered
      return apiSuccess(
        { verificationRequired: requireVerification },
        {
          message: requireVerification
            ? 'Registration received. If this email is new, check your inbox for a verification link.'
            : 'Registration received. If this email is new, your account is ready — you can sign in now.',
          status: 201,
        }
      );
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    await User.create({
      name,
      email,
      password: hashedPassword,
      emailVerified: requireVerification ? null : new Date(),
    });

    if (!requireVerification) {
      return apiSuccess(
        { verificationRequired: false },
        {
          message: 'Account created successfully! You can sign in now.',
          status: 201,
        }
      );
    }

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
      text: `Welcome to QuizAI, ${name}! Verify your email by opening: ${verifyUrl}`,
      html: `<p>Welcome to <strong>QuizAI</strong>, ${name}!</p><p>Click <a href="${verifyUrl}">here</a> to verify your email address. This link expires in 24 hours.</p>`,
    });

    return apiSuccess(
      {
        verificationRequired: true,
        ...(process.env.NODE_ENV === 'test' ? { devVerificationToken: raw } : {}),
      },
      {
        message:
          'Registration received. Check your email for a verification link before signing in.',
        status: 201,
      }
    );
  } catch (error) {
    return handleApiError(error, logger);
  }
}
