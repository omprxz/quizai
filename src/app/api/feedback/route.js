import connectDb from '@/lib/db';
import Feedback from '@/models/feedback';
import { getSessionUser } from '@/lib/authSession';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { feedbackSchema } from '@/lib/validation';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { verifyCsrfOrigin } from '@/lib/csrf';
import logger from '@/lib/logger';

export async function POST(req) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  try {
    const ip = getClientIp(req);
    const rl = await checkRateLimit({ key: `feedback:${ip}`, limit: 10, windowSec: 60 * 15 });
    if (!rl.allowed) {
      return apiError('Too many feedback submissions. Please try again later.', {
        status: 429,
        code: 'RATE_LIMITED',
      });
    }

    await connectDb();
    const sessionUser = await getSessionUser();
    const body = await req.json();
    const parsed = feedbackSchema.parse(body);

    const finalName = sessionUser?.name || parsed.name;
    const finalEmail = sessionUser?.email || parsed.email;

    if (!finalName || !finalEmail) {
      return apiError('Name and email are required when submitting anonymously.', {
        status: 400,
        code: 'VALIDATION_ERROR',
      });
    }

    await Feedback.create({
      userid: sessionUser?.id || null,
      name: finalName,
      email: finalEmail,
      category: parsed.category,
      message: parsed.message,
    });

    return apiSuccess({}, { message: 'Feedback saved. Thank you!', status: 201 });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
