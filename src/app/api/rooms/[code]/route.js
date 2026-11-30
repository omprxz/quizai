import mongoose from 'mongoose';
import { z } from 'zod';
import connectDb from '@/lib/db';
import LiveRoom from '@/models/liveRoom';
import Quiz from '@/models/quiz';
import { getSessionUser, requireSessionUser } from '@/lib/authSession';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { verifyCsrfOrigin } from '@/lib/csrf';
import logger from '@/lib/logger';

export function buildRoomSnapshot(room, quiz, { isHost = false, playerId = null } = {}) {
  const questions = quiz?.questions || [];
  const qIdx = room.currentQuestionIndex || 0;
  const currentRaw = questions[qIdx] || null;
  const revealAnswers = room.status === 'reveal' || room.status === 'finished' || isHost;

  const currentQuestion = currentRaw
    ? {
        index: qIdx,
        question_type: currentRaw.question_type,
        question_text: currentRaw.question_text,
        options: currentRaw.options || [],
        ...(revealAnswers ? { correct_answers: currentRaw.correct_answers, reason: currentRaw.reason } : {}),
      }
    : null;

  const leaderboard = [...(room.players || [])]
    .sort((a, b) => b.score - a.score)
    .map((p, idx) => ({
      rank: idx + 1,
      playerId: p.playerId,
      nickname: p.nickname,
      score: p.score,
      streak: p.streak,
      answeredCurrent: (p.answers || []).some((a) => a.questionIndex === qIdx),
    }));

  const me = playerId ? (room.players || []).find((p) => p.playerId === playerId) : null;
  const myCurrentAnswer = me
    ? (me.answers || []).find((a) => a.questionIndex === qIdx) || null
    : null;

  const remainingSec =
    room.status === 'question' && room.questionStartedAt
      ? Math.max(
          0,
          Math.ceil(
            (new Date(room.questionStartedAt).getTime() +
              room.questionDurationSec * 1000 -
              Date.now()) /
              1000
          )
        )
      : 0;

  return {
    code: room.code,
    status: room.status,
    quizTitle: quiz?.title || 'Live Quiz',
    totalQuestions: questions.length,
    currentQuestionIndex: qIdx,
    questionDurationSec: room.questionDurationSec,
    remainingSec,
    playerCount: (room.players || []).length,
    isHost,
    currentQuestion,
    leaderboard,
    myPlayer: me
      ? {
          playerId: me.playerId,
          nickname: me.nickname,
          score: me.score,
          streak: me.streak,
          answeredCurrent: Boolean(myCurrentAnswer),
          lastPointsAwarded: myCurrentAnswer?.pointsAwarded ?? null,
          lastIsCorrect: myCurrentAnswer?.isCorrect ?? null,
        }
      : null,
  };
}

export async function GET(req, context) {
  try {
    await connectDb();
    const { code } = await context.params;
    const roomCode = String(code || '').trim().toUpperCase();

    const room = await LiveRoom.findOne({ code: roomCode }).lean();
    if (!room) {
      return apiError('Room not found or expired', { status: 404, code: 'NOT_FOUND' });
    }

    const quiz = await Quiz.findById(room.quizId).select('title questions').lean();
    const sessionUser = await getSessionUser();
    const isHost = Boolean(sessionUser && String(room.hostId) === sessionUser.id);
    const url = new URL(req.url);
    const playerId = url.searchParams.get('playerId');

    return apiSuccess({
      room: buildRoomSnapshot(room, quiz, { isHost, playerId }),
    });
  } catch (error) {
    return handleApiError(error, logger);
  }
}

const hostActionSchema = z.object({
  action: z.enum(['start', 'reveal', 'next', 'finish']),
});

export async function PATCH(req, context) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  try {
    const sessionUser = await requireSessionUser();
    await connectDb();
    const { code } = await context.params;
    const roomCode = String(code || '').trim().toUpperCase();

    const room = await LiveRoom.findOne({ code: roomCode });
    if (!room) {
      return apiError('Room not found', { status: 404, code: 'NOT_FOUND' });
    }
    if (String(room.hostId) !== sessionUser.id) {
      return apiError('Only the room host can control the game', {
        status: 403,
        code: 'FORBIDDEN',
      });
    }

    const body = await req.json();
    const { action } = hostActionSchema.parse(body);
    const quiz = await Quiz.findById(room.quizId).select('title questions').lean();
    const totalQuestions = quiz?.questions?.length || 0;

    if (action === 'start') {
      room.status = 'question';
      room.currentQuestionIndex = 0;
      room.questionStartedAt = new Date();
    } else if (action === 'reveal') {
      room.status = 'reveal';
    } else if (action === 'next') {
      const nextIdx = room.currentQuestionIndex + 1;
      if (nextIdx >= totalQuestions) {
        room.status = 'finished';
      } else {
        room.currentQuestionIndex = nextIdx;
        room.status = 'question';
        room.questionStartedAt = new Date();
      }
    } else if (action === 'finish') {
      room.status = 'finished';
    }

    await room.save();
    return apiSuccess({
      room: buildRoomSnapshot(room.toObject(), quiz, { isHost: true }),
    });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
