import crypto from 'node:crypto';
import { z } from 'zod';
import connectDb from '@/lib/db';
import LiveRoom from '@/models/liveRoom';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import logger from '@/lib/logger';

const joinSchema = z.object({
  nickname: z.string().trim().min(1, 'Nickname is required').max(32),
});

export async function POST(req, context) {
  try {
    const ip = getClientIp(req);
    const rl = await checkRateLimit({ key: `room-join:${ip}`, limit: 30, windowSec: 60 });
    if (!rl.allowed) {
      return apiError('Too many join attempts', { status: 429, code: 'RATE_LIMITED' });
    }

    await connectDb();
    const { code } = await context.params;
    const roomCode = String(code || '').trim().toUpperCase();

    const body = await req.json();
    const { nickname } = joinSchema.parse(body);

    const room = await LiveRoom.findOne({ code: roomCode });
    if (!room) {
      return apiError('Room not found', { status: 404, code: 'NOT_FOUND' });
    }
    if (room.status === 'finished') {
      return apiError('This live room has already ended', { status: 400, code: 'ROOM_ENDED' });
    }

    const playerId = crypto.randomUUID();
    room.players.push({
      playerId,
      nickname,
      score: 0,
      streak: 0,
      answers: [],
    });
    await room.save();

    return apiSuccess(
      { playerId, nickname, code: room.code },
      { message: 'Joined live room', status: 201 }
    );
  } catch (error) {
    return handleApiError(error, logger);
  }
}
