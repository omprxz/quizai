import { z } from 'zod';
import connectDb from '@/lib/db';
import LiveRoom from '@/models/liveRoom';
import Quiz from '@/models/quiz';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { jaroWinklerDistance } from '@/lib/similarity';
import logger from '@/lib/logger';

const answerSchema = z.object({
  playerId: z.string().min(1),
  questionIndex: z.coerce.number().int().min(0),
  selected: z.array(z.union([z.number(), z.string()])).min(1),
});

export async function POST(req, context) {
  try {
    await connectDb();
    const { code } = await context.params;
    const roomCode = String(code || '').trim().toUpperCase();

    const body = await req.json();
    const { playerId, questionIndex, selected } = answerSchema.parse(body);

    const room = await LiveRoom.findOne({ code: roomCode });
    if (!room) {
      return apiError('Room not found', { status: 404, code: 'NOT_FOUND' });
    }
    if (room.status !== 'question' || room.currentQuestionIndex !== questionIndex) {
      return apiError('Question is not currently open for answers', {
        status: 400,
        code: 'QUESTION_CLOSED',
      });
    }

    const player = room.players.find((p) => p.playerId === playerId);
    if (!player) {
      return apiError('Player not found in this room', { status: 404, code: 'PLAYER_NOT_FOUND' });
    }

    if (player.answers.some((a) => a.questionIndex === questionIndex)) {
      return apiError('You already answered this question', {
        status: 409,
        code: 'ALREADY_ANSWERED',
      });
    }

    const quiz = await Quiz.findById(room.quizId).select('questions').lean();
    const question = quiz?.questions?.[questionIndex];
    if (!question) {
      return apiError('Question not found', { status: 404, code: 'NOT_FOUND' });
    }

    let isCorrect = false;
    if (question.question_type === 'subjective') {
      const sim = jaroWinklerDistance(String(selected[0] ?? ''), String(question.correct_answers?.[0] ?? ''));
      isCorrect = sim > 0.7;
    } else if (question.question_type === 'single_correct') {
      isCorrect = Number(question.correct_answers?.[0]) === Number(selected[0]);
    } else {
      const correctSet = new Set((question.correct_answers || []).map(Number));
      const userSet = new Set(selected.map(Number));
      isCorrect = userSet.size === correctSet.size && [...userSet].every((x) => correctSet.has(x));
    }

    let pointsAwarded = 0;
    if (isCorrect) {
      const elapsedSec = room.questionStartedAt
        ? Math.max(0, (Date.now() - new Date(room.questionStartedAt).getTime()) / 1000)
        : 0;
      const ratio = Math.max(0, 1 - elapsedSec / room.questionDurationSec);
      const streakBonus = Math.min(player.streak * 50, 250);
      pointsAwarded = Math.round(500 + 500 * ratio + streakBonus);
      player.streak += 1;
      player.score += pointsAwarded;
    } else {
      player.streak = 0;
    }

    player.answers.push({
      questionIndex,
      selected,
      isCorrect,
      pointsAwarded,
      answeredAt: new Date(),
    });

    await room.save();

    return apiSuccess({
      isCorrect,
      pointsAwarded,
      totalScore: player.score,
      streak: player.streak,
    });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
