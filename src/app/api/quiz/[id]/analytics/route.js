import mongoose from 'mongoose';
import connectDb from '@/lib/db';
import Quiz from '@/models/quiz';
import ResponseModel from '@/models/response';
import { requireSessionUser } from '@/lib/authSession';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import logger from '@/lib/logger';

export async function GET(req, context) {
  try {
    const sessionUser = await requireSessionUser();
    await connectDb();
    const { id } = await context.params;

    if (!id || !mongoose.isValidObjectId(id)) {
      return apiError('Invalid Quiz ID', { status: 400, code: 'INVALID_ID' });
    }

    const quiz = await Quiz.findById(id)
      .select('userid title total_questions passing_score visibility questions createdAt')
      .lean();

    if (!quiz) {
      return apiError('Quiz not found', { status: 404, code: 'NOT_FOUND' });
    }
    if (String(quiz.userid) !== sessionUser.id) {
      return apiError('Only the quiz creator can view quiz analytics', {
        status: 403,
        code: 'FORBIDDEN',
      });
    }

    const responses = await ResponseModel.find({ quizid: quiz._id })
      .select('percentage passing_score timeTaken questions createdAt')
      .lean();

    const totalAttempts = responses.length;
    const avgScore =
      totalAttempts > 0
        ? Number(
            (responses.reduce((s, r) => s + (r.percentage || 0), 0) / totalAttempts).toFixed(1)
          )
        : 0;
    const avgTimeTaken =
      totalAttempts > 0
        ? Math.round(responses.reduce((s, r) => s + (r.timeTaken || 0), 0) / totalAttempts)
        : 0;

    const passThreshold = quiz.passing_score ?? 50;
    const passedCount = responses.filter((r) => (r.percentage || 0) >= passThreshold).length;
    const passRate = totalAttempts > 0 ? Number(((passedCount / totalAttempts) * 100).toFixed(1)) : 0;

    const buckets = [
      { label: '0–19%', min: 0, max: 20, count: 0 },
      { label: '20–39%', min: 20, max: 40, count: 0 },
      { label: '40–59%', min: 40, max: 60, count: 0 },
      { label: '60–79%', min: 60, max: 80, count: 0 },
      { label: '80–100%', min: 80, max: 101, count: 0 },
    ];
    for (const r of responses) {
      const pct = r.percentage || 0;
      const b = buckets.find((x) => pct >= x.min && pct < x.max);
      if (b) b.count++;
    }

    // Per-question stats (hardest questions + time per question)
    const questionAgg = new Map();
    for (const q of quiz.questions || []) {
      questionAgg.set(String(q._id), {
        questionId: String(q._id),
        questionText: q.question_text,
        questionType: q.question_type,
        attempts: 0,
        correct: 0,
        wrong: 0,
        skipped: 0,
        totalTimeSec: 0,
        timeSamples: 0,
      });
    }

    for (const resp of responses) {
      for (const rq of resp.questions || []) {
        const entry =
          questionAgg.get(String(rq._id)) ||
          [...questionAgg.values()].find((x) => x.questionText === rq.question_text);
        if (!entry) continue;
        entry.attempts++;
        if (rq.result === 'correct') entry.correct++;
        else if (rq.result === 'skipped') entry.skipped++;
        else entry.wrong++;
        if (typeof rq.timeSpentSec === 'number' && rq.timeSpentSec >= 0) {
          entry.totalTimeSec += rq.timeSpentSec;
          entry.timeSamples++;
        }
      }
    }

    const questionStats = [...questionAgg.values()].map((item) => ({
      questionId: item.questionId,
      questionText: item.questionText,
      questionType: item.questionType,
      attempts: item.attempts,
      accuracyRate:
        item.attempts > 0 ? Number(((item.correct / item.attempts) * 100).toFixed(1)) : 0,
      skippedCount: item.skipped,
      avgTimeSec:
        item.timeSamples > 0 ? Math.round(item.totalTimeSec / item.timeSamples) : null,
    }));

    const hardestQuestions = [...questionStats]
      .filter((q) => q.attempts > 0)
      .sort((a, b) => a.accuracyRate - b.accuracyRate)
      .slice(0, 5);

    return apiSuccess({
      analytics: {
        quizId: String(quiz._id),
        title: quiz.title,
        visibility: quiz.visibility,
        totalAttempts,
        avgScore,
        passRate,
        avgTimeTaken,
        scoreDistribution: buckets.map(({ label, count }) => ({ label, count })),
        questionStats,
        hardestQuestions,
      },
    });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
