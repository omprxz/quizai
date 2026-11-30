import { cookies } from 'next/headers';
import { z } from 'zod';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { verifyCsrfOrigin } from '@/lib/csrf';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import {
  DEPLOY_COOKIE_NAME,
  createDeploySessionToken,
  getDeployCookieOptions,
  getDeploySecret,
  verifyDeploySecretValue,
} from '@/lib/deployAuth';
import logger from '@/lib/logger';

const authSchema = z.object({
  secret: z.string().min(1, 'Deploy secret is required'),
});

export async function POST(req) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  try {
    if (!getDeploySecret()) {
      return apiError(
        'Deploy dashboard is disabled: DEPLOY_SECRET (min 16 chars) is not configured on the server.',
        { status: 503, code: 'DEPLOY_NOT_CONFIGURED' }
      );
    }

    const ip = getClientIp(req);
    const rl = await checkRateLimit({
      key: `deploy-auth:${ip}`,
      limit: 10,
      windowSec: 60 * 15,
    });
    if (!rl.allowed) {
      return apiError('Too many authentication attempts. Please wait and try again.', {
        status: 429,
        code: 'RATE_LIMITED',
      });
    }

    const body = await req.json();
    const { secret } = authSchema.parse(body);

    if (!verifyDeploySecretValue(secret)) {
      return apiError('Invalid deploy secret.', {
        status: 401,
        code: 'INVALID_DEPLOY_SECRET',
      });
    }

    const token = createDeploySessionToken();
    const cookieStore = await cookies();
    cookieStore.set(DEPLOY_COOKIE_NAME, token, getDeployCookieOptions());

    return apiSuccess({ authenticated: true }, { message: 'Deploy console unlocked.' });
  } catch (error) {
    return handleApiError(error, logger);
  }
}

export async function DELETE(req) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  const cookieStore = await cookies();
  cookieStore.set(DEPLOY_COOKIE_NAME, '', getDeployCookieOptions(0));
  return apiSuccess({ authenticated: false }, { message: 'Deploy console locked.' });
}
