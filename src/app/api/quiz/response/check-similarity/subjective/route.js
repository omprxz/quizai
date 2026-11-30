import { z } from 'zod';
import { apiSuccess, handleApiError } from '@/lib/errors';
import { jaroWinklerDistance } from '@/lib/similarity';
import logger from '@/lib/logger';

const similaritySchema = z.object({
  answers: z
    .array(
      z.object({
        correct: z.string().optional().default(''),
        user: z.string().optional().default(''),
        questionId: z.string().nullable().optional().default(null),
      })
    )
    .max(50),
});

export async function POST(request) {
  try {
    const body = await request.json();
    const { answers } = similaritySchema.parse(body);

    const results = answers.map(({ correct, user, questionId }) => {
      const score = jaroWinklerDistance(user, correct);
      return { score, correct: score > 0.7, questionId };
    });

    return apiSuccess({ data: results }, { message: 'Similarity evaluated' });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
