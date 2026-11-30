import connectDb from '@/lib/db';
import LiveRoom from '@/models/liveRoom';
import Quiz from '@/models/quiz';
import { getSessionUser } from '@/lib/authSession';
import { buildRoomSnapshot } from '@/app/api/rooms/[code]/route';

export const dynamic = 'force-dynamic';

/**
 * Serverless-friendly SSE endpoint emitting room state snapshots for up to 20s;
 * EventSource automatically reconnects cleanly.
 */
export async function GET(req, context) {
  await connectDb();
  const { code } = await context.params;
  const roomCode = String(code || '').trim().toUpperCase();
  const url = new URL(req.url);
  const playerId = url.searchParams.get('playerId');
  const sessionUser = await getSessionUser();

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      req.signal?.addEventListener('abort', () => {
        closed = true;
      });

      const quizDoc = await LiveRoom.findOne({ code: roomCode })
        .select('quizId hostId')
        .lean()
        .then(async (r) => {
          if (!r) return null;
          return Quiz.findById(r.quizId).select('title questions').lean();
        });

      for (let tick = 0; tick < 18 && !closed; tick++) {
        try {
          const room = await LiveRoom.findOne({ code: roomCode }).lean();
          if (!room) {
            controller.enqueue(encoder.encode(`event: error\ndata: {"message":"Room not found"}\n\n`));
            break;
          }
          const isHost = Boolean(sessionUser && String(room.hostId) === sessionUser.id);
          const snapshot = buildRoomSnapshot(room, quizDoc, { isHost, playerId });
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(snapshot)}\n\n`));
          if (room.status === 'finished') {
            break;
          }
        } catch {
          break;
        }
        await new Promise((r) => setTimeout(r, 1000));
      }

      if (!closed) {
        try {
          controller.close();
        } catch {}
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
