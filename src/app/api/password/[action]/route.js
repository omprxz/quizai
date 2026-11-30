import bcrypt from 'bcryptjs';
import connectDb from '@/lib/db';
import User from '@/models/user';
import Otp from '@/models/otp';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { requireSessionUser } from '@/lib/authSession';
import { modifyPasswordSchema, resetPasswordSchema } from '@/lib/validation';
import { assertStrongPassword } from '@/lib/password';
import { timingSafeHashEquals } from '@/lib/tokens';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { verifyCsrfOrigin } from '@/lib/csrf';
import logger from '@/lib/logger';

export async function POST(req, context) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  try {
    const { action } = await context.params;
    await connectDb();

    if (action === 'modify') {
      const sessionUser = await requireSessionUser();
      const body = await req.json();
      const { password, newPassword } = modifyPasswordSchema.parse(body);

      const strength = assertStrongPassword(newPassword);
      if (!strength.ok) {
        return apiError(strength.message, { status: 400, code: 'WEAK_PASSWORD' });
      }

      const user = await User.findById(sessionUser.id).select('+password');
      if (!user) {
        return apiError('Account not found', { status: 404, code: 'NOT_FOUND' });
      }

      if (!user.password) {
        return apiError(
          'This account uses social login and does not have a current password. Use "Reset Password" to set one.',
          { status: 400, code: 'NO_LOCAL_PASSWORD' }
        );
      }

      const isMatch = await bcrypt.compare(password, user.password);
      if (!isMatch) {
        return apiError('Incorrect current password', { status: 400, code: 'INVALID_PASSWORD' });
      }

      user.password = await bcrypt.hash(newPassword, 12);
      await user.save();

      return apiSuccess({}, { message: 'Password updated successfully' });
    }

    if (action === 'reset') {
      const ip = getClientIp(req);
      const rl = await checkRateLimit({ key: `pw-reset:${ip}`, limit: 10, windowSec: 60 * 15 });
      if (!rl.allowed) {
        return apiError('Too many reset attempts. Please try again later.', {
          status: 429,
          code: 'RATE_LIMITED',
        });
      }

      const body = await req.json();
      const { otp, email, newPassword } = resetPasswordSchema.parse(body);

      const strength = assertStrongPassword(newPassword);
      if (!strength.ok) {
        return apiError(strength.message, { status: 400, code: 'WEAK_PASSWORD' });
      }

      const otpRecord = await Otp.findOne({
        email,
        purpose: 'reset_password',
        usedAt: null,
        expiresAt: { $gt: new Date() },
      }).sort({ createdAt: -1 });

      if (!otpRecord || otpRecord.attempts >= 5) {
        return apiError('Reset code is invalid or expired', {
          status: 400,
          code: 'INVALID_OTP',
        });
      }

      if (!timingSafeHashEquals(otp, otpRecord.tokenHash)) {
        otpRecord.attempts += 1;
        await otpRecord.save();
        return apiError('Reset code is invalid or expired', {
          status: 400,
          code: 'INVALID_OTP',
        });
      }

      otpRecord.usedAt = new Date();
      await otpRecord.save();

      const hashedPassword = await bcrypt.hash(newPassword, 12);
      const updateResult = await User.updateOne(
        { email },
        { $set: { password: hashedPassword, emailVerified: new Date() } }
      );

      if (!updateResult.matchedCount) {
        return apiError('Reset code is invalid or expired', {
          status: 400,
          code: 'INVALID_OTP',
        });
      }

      return apiSuccess({}, { message: 'Password reset successfully. You can now log in.' });
    }

    return apiError('Action not found', { status: 404, code: 'NOT_FOUND' });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
