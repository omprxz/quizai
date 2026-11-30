import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required').optional(),
  AUTH_SECRET: z.string().min(16, 'AUTH_SECRET must be at least 16 characters').optional(),
  NEXT_PUBLIC_APP_URL: z.string().url().optional(),
  // OAuth providers (optional — enabled only when both ID & Secret are set)
  GITHUB_CLIENT_ID: z.string().optional(),
  GITHUB_CLIENT_SECRET: z.string().optional(),
  FACEBOOK_CLIENT_ID: z.string().optional(),
  FACEBOOK_CLIENT_SECRET: z.string().optional(),
  TWITTER_CLIENT_ID: z.string().optional(),
  TWITTER_CLIENT_SECRET: z.string().optional(),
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
    AUTH_SECRET:
      process.env.AUTH_SECRET ||
      process.env.NEXTAUTH_SECRET ||
      process.env.JWT_SECRET ||
      undefined,
    NEXT_PUBLIC_APP_URL:
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.NEXTAUTH_URL ||
      process.env.APP_URL ||
      'http://localhost:3000',
    GITHUB_CLIENT_ID: process.env.AUTH_GITHUB_ID || process.env.GITHUB_CLIENT_ID || undefined,
    GITHUB_CLIENT_SECRET:
      process.env.AUTH_GITHUB_SECRET || process.env.GITHUB_CLIENT_SECRET || undefined,
    FACEBOOK_CLIENT_ID:
      process.env.AUTH_FACEBOOK_ID || process.env.FACEBOOK_CLIENT_ID || undefined,
    FACEBOOK_CLIENT_SECRET:
      process.env.AUTH_FACEBOOK_SECRET || process.env.FACEBOOK_CLIENT_SECRET || undefined,
    TWITTER_CLIENT_ID:
      process.env.AUTH_TWITTER_ID || process.env.TWITTER_CLIENT_ID || undefined,
    TWITTER_CLIENT_SECRET:
      process.env.AUTH_TWITTER_SECRET || process.env.TWITTER_CLIENT_SECRET || undefined,
    GOOGLE_CLIENT_ID:
      process.env.AUTH_GOOGLE_ID || process.env.GOOGLE_CLIENT_ID || undefined,
    GOOGLE_CLIENT_SECRET:
      process.env.AUTH_GOOGLE_SECRET || process.env.GOOGLE_CLIENT_SECRET || undefined,
    SMTP_HOST: process.env.SMTP_HOST || (process.env.GMAIL_APP_PASSWORD || process.env.GAMIL_APP_PASSWORD ? 'smtp.gmail.com' : undefined),
    SMTP_PORT: process.env.SMTP_PORT || 465,
    SMTP_USER: process.env.SMTP_USER || process.env.GMAIL_USER || undefined,
    SMTP_PASS:
      process.env.SMTP_PASS ||
      process.env.GMAIL_APP_PASSWORD ||
      process.env.GAMIL_APP_PASSWORD ||
      undefined,
    SMTP_FROM: process.env.SMTP_FROM || process.env.SMTP_USER || process.env.GMAIL_USER || 'no-reply@quizai.app',
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL || undefined,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN || undefined,
    SENTRY_DSN: process.env.SENTRY_DSN || undefined,
  };

  if (strict) {
    const missing = [];
    if (!raw.MONGODB_URI) missing.push('MONGODB_URI');
    if (!raw.AUTH_SECRET) missing.push('AUTH_SECRET (or NEXTAUTH_SECRET)');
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

export function getEnabledOAuthProviders() {
  const env = getEnv();
  return {
    github: Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET),
    facebook: Boolean(env.FACEBOOK_CLIENT_ID && env.FACEBOOK_CLIENT_SECRET),
    twitter: Boolean(env.TWITTER_CLIENT_ID && env.TWITTER_CLIENT_SECRET),
    google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
  };
}
