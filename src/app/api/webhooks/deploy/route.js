import { z } from 'zod';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { verifyCsrfOrigin } from '@/lib/csrf';
import { isDeployRequestAuthorized } from '@/lib/deployAuth';
import { startDeployment } from '@/lib/deploy';
import logger from '@/lib/logger';

const deploySchema = z.object({
  mode: z.enum(['quick', 'full']),
  confirm: z.literal(true),
});

export async function POST(req) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  try {
    const { configured, authorized } = await isDeployRequestAuthorized(req);
    if (!configured) {
      return apiError(
        'DEPLOY_SECRET (min 16 characters) is not configured on the server.',
        { status: 503, code: 'DEPLOY_NOT_CONFIGURED' }
      );
    }
    if (!authorized) {
      return apiError('Authentication required.', {
        status: 401,
        code: 'UNAUTHORIZED',
      });
    }

    const body = await req.json();
    const { mode } = deploySchema.parse(body);

    const state = startDeployment(mode);
    logger.info('Deployment triggered via /webhooks', {
      runId: state.runId,
      mode,
    });

    return apiSuccess(
      { state },
      {
        status: 202,
        message: `${mode === 'full' ? 'Full' : 'Quick'} deployment started.`,
      }
    );
  } catch (error) {
    if (error?.code === 'DEPLOY_IN_PROGRESS') {
      return apiError('A deployment is already running. Wait for it to finish.', {
        status: 409,
        code: 'DEPLOY_IN_PROGRESS',
      });
    }
    return handleApiError(error, logger);
  }
}
