import connectDb from '@/lib/db';
import User from '@/models/user';
import { apiSuccess, handleApiError } from '@/lib/errors';
import logger from '@/lib/logger';

export async function GET(req) {
  try {
    await connectDb();
    const url = new URL(req.url);
    const limit = Math.min(50, Math.max(1, parseInt(url.searchParams.get('limit') || '25', 10) || 25));

    const leaders = await User.find({ leaderboardOptIn: true })
      .sort({ xp: -1, streak: -1 })
      .limit(limit)
      .select('name image xp level streak longestStreak badges')
      .lean();

    const ranked = leaders.map((u, idx) => ({
      rank: idx + 1,
      id: String(u._id),
      name: u.name,
      image: u.image || null,
      xp: u.xp || 0,
      level: u.level || 1,
      streak: u.streak || 0,
      badgeCount: (u.badges || []).length,
    }));

    return apiSuccess({ leaders: ranked });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
