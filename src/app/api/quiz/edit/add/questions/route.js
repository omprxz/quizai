import { z } from 'zod';
import { requireSessionUser } from '@/lib/authSession';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { addQuestionsWithAi, extractUserAiKeys } from '@/lib/ai';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { verifyCsrfOrigin } from '@/lib/csrf';
import logger from '@/lib/logger';

export const maxDuration = 60;

const addQuestionsSchema = z.object({
  description: z.string().trim().min(3).max(5000),
  total_questions: z.coerce.number().int().min(1).max(30),
  level: z.string().trim().min(1).max(40).default('Medium'),
  type: z.array(z.enum(['single_correct', 'multi_correct', 'subjective'])).min(1),
  language: z.string().trim().min(1).max(50).default('English'),
  oldQuestions: z.array(z.string()).max(100).optional().default([]),
});

export async function POST(req) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  try {
    const sessionUser = await requireSessionUser();
    const ip = getClientIp(req);

    const [burstRl, dailyQuota] = await Promise.all([
      checkRateLimit({ key: `ai-add-burst:${sessionUser.id}:${ip}`, limit: 8, windowSec: 60 }),
      checkRateLimit({ key: `ai-daily:${sessionUser.id}`, limit: 25, windowSec: 86400 }),
    ]);

    if (!burstRl.allowed) {
      return apiError('Too many AI requests. Please wait a minute.', {
        status: 429,
        code: 'RATE_LIMITED',
      });
    }
    if (!dailyQuota.allowed) {
      return apiError('Daily AI generation quota (25/day) reached.', {
        status: 429,
        code: 'DAILY_QUOTA_EXCEEDED',
      });
    }

    const body = await req.json();
    const parsed = addQuestionsSchema.parse(body);
    const userKeys = extractUserAiKeys(req);

    const { questions, meta } = await addQuestionsWithAi({ ...parsed, userKeys });

    return apiSuccess(
      { questions, aiMeta: { provider: meta.provider, model: meta.model } },
      { message: 'Questions generated successfully' }
    );
  } catch (error) {
    return handleApiError(error, logger);
  }
}
