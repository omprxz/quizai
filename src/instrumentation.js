export async function register() {
  if (
    process.env.NEXT_RUNTIME === 'nodejs' &&
    process.env.NEXT_PHASE !== 'phase-production-build' &&
    process.env.SKIP_ENV_VALIDATION !== 'true'
  ) {
    const { getEnv } = await import('@/lib/env');
    getEnv({ strict: true });
  }
}
