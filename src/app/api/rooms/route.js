import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import connectDb from '@/lib/db';
import LiveRoom from '@/models/liveRoom';
import Quiz from '@/models/quiz';
import { requireSessionUser } from '@/lib/authSession';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { verifyCsrfOrigin } from '@/lib/csrf';
import logger from '@/lib/logger';

const createRoomSchema = z.object({
  quizId: z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid Quiz ID'),
  questionDurationSec: z.coerce.number().int().min(5).max(120).optional().default(20),
});

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return code;
}

export async function POST(req) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  try {
    const sessionUser = await requireSessionUser();
    await connectDb();

    const body = await req.json();
    const { quizId, questionDurationSec } = createRoomSchema.parse(body);

    const quiz = await Quiz.findById(quizId).select('_id userid title visibility questions').lean();
    if (!quiz) {
      return apiError('Quiz not found', { status: 404, code: 'NOT_FOUND' });
    }
    if (quiz.visibility !== 'public' && String(quiz.userid) !== sessionUser.id) {
      return apiError('Forbidden', { status: 403, code: 'FORBIDDEN' });
    }
    if (!quiz.questions?.length) {
      return apiError('Quiz has no questions', { status: 400, code: 'EMPTY_QUIZ' });
    }

    let code = generateRoomCode();
    for (let i = 0; i < 5; i++) {
      const exists = await LiveRoom.exists({ code });
      if (!exists) break;
      code = generateRoomCode();
    }

    const room = await LiveRoom.create({
      code,
      hostId: sessionUser.id,
      quizId: quiz._id,
      questionDurationSec,
      status: 'lobby',
      currentQuestionIndex: 0,
    });

    return apiSuccess(
      {
        room: {
          code: room.code,
          status: room.status,
          quizTitle: quiz.title,
          questionDurationSec: room.questionDurationSec,
        },
      },
      { message: 'Live room created', status: 201 }
    );
  } catch (error) {
    return handleApiError(error, logger);
  }
}
