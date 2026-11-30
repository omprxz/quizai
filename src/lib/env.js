import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required').optional(),
  AUTH_SECRET: z.string().min(16, 'AUTH_SECRET must be at least 16 characters').optional(),
  NEXT_PUBLIC_APP_URL: z.string().url().optional(),
  // OAuth provider (optional — enabled only when both ID & Secret are set)
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  // SMTP
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  // Upstash Redis (optional)
  UPSTASH_REDIS_REST_URL: z.string().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
  // Sentry (optional)
  SENTRY_DSN: z.string().optional(),
});

let cachedEnv = null;

export function getEnv({ strict = false } = {}) {
  const raw = {
    NODE_ENV: process.env.NODE_ENV || 'development',
    MONGODB_URI: process.env.MONGODB_URI || undefined,
    AUTH_SECRET: process.env.AUTH_SECRET || undefined,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || undefined,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || undefined,
    SMTP_HOST: process.env.SMTP_HOST || undefined,
    SMTP_PORT: process.env.SMTP_PORT || 465,
    SMTP_USER: process.env.SMTP_USER || undefined,
    SMTP_PASS: process.env.SMTP_PASS || undefined,
    SMTP_FROM: process.env.SMTP_FROM || process.env.SMTP_USER || 'no-reply@quizai.app',
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL || undefined,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN || undefined,
    SENTRY_DSN: process.env.SENTRY_DSN || undefined,
  };

  if (strict) {
    const missing = [];
    if (!raw.MONGODB_URI) missing.push('MONGODB_URI');
    if (!raw.AUTH_SECRET) missing.push('AUTH_SECRET');
    if (missing.length > 0) {
      throw new Error(
        `Missing required environment variables: ${missing.join(', ')}. Check .env.example and configure .env.local.`
      );
    }
  }

  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    if (strict) {
      const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      throw new Error(`Invalid environment configuration: ${issues}`);
    }
    return raw;
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}

/**
 * Derive the public origin from request headers (honoring host / x-forwarded-*),
 * falling back to NEXT_PUBLIC_APP_URL when unavailable.
 */
export function getRequestOrigin(req) {
  const host =
    req?.headers?.get?.('x-forwarded-host') || req?.headers?.get?.('host');
  if (host) {
    const protoHeader = req.headers.get('x-forwarded-proto');
    const proto = protoHeader
      ? protoHeader.split(',')[0].trim()
      : req?.nextUrl?.protocol?.replace(':', '') ||
        (host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https');
    return `${proto}://${host}`;
  }
  return getEnv().NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
}

export function getEnabledOAuthProviders() {
  const env = getEnv();
  return {
    google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
  };
}
