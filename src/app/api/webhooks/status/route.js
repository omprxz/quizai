import { apiError, apiSuccess } from '@/lib/errors';
import { isDeployRequestAuthorized } from '@/lib/deployAuth';
import { readDeployLogs, readDeployState } from '@/lib/deploy';

export const dynamic = 'force-dynamic';

export async function GET(req) {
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

  const state = readDeployState();
  const logs = readDeployLogs();

  return apiSuccess({
    authenticated: true,
    configured: true,
    state,
    logs,
  });
}
