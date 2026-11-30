import User from '@/models/user';
import Flashcard from '@/models/flashcard';

export function calculateLevelFromXp(xp) {
  return Math.max(1, Math.floor(Math.sqrt((xp || 0) / 100)) + 1);
}

export function getTodayUtcDateString(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function getYesterdayUtcDateString(date = new Date()) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Pure SM-2 spaced repetition update.
 * quality: 0 (Again), 3 (Hard), 4 (Good), 5 (Easy)
 */
export function computeSm2Update({ repetitions = 0, intervalDays = 0, easeFactor = 2.5 }, quality) {
  const q = Math.max(0, Math.min(5, Number(quality)));
  let nextReps = repetitions;
  let nextInterval = intervalDays;

  if (q < 3) {
    nextReps = 0;
    nextInterval = 1;
  } else {
    if (repetitions === 0) {
      nextInterval = 1;
    } else if (repetitions === 1) {
      nextInterval = 6;
    } else {
      nextInterval = Math.round(intervalDays * easeFactor);
    }
    nextReps = repetitions + 1;
  }

  const nextEase = Math.max(
    1.3,
    Number((easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))).toFixed(2))
  );

  const nextReviewAt = new Date(Date.now() + nextInterval * 24 * 60 * 60 * 1000);
  return {
    repetitions: nextReps,
    intervalDays: nextInterval,
    easeFactor: nextEase,
    nextReviewAt,
  };
}

export function buildAwardedBadges({ user, percentage, totalAttempts }) {
  const existingIds = new Set((user.badges || []).map((b) => b.id));
  const newlyEarned = [];

  const grant = (id, name, description, icon) => {
    if (!existingIds.has(id)) {
      existingIds.add(id);
      newlyEarned.push({ id, name, description, icon, earnedAt: new Date() });
    }
  };

  if (totalAttempts >= 1) {
    grant('first_quiz', 'First Steps', 'Completed your first quiz', 'sparkles');
  }
  if (percentage === 100) {
    grant('perfect_score', 'Perfectionist', 'Scored 100% on a quiz', 'trophy');
  }
  if ((user.streak || 0) >= 3) {
    grant('streak_3', 'On Fire', 'Reached a 3-day study streak', 'flame');
  }
  if ((user.streak || 0) >= 7) {
    grant('streak_7', 'Unstoppable', 'Reached a 7-day study streak', 'zap');
  }
  if ((user.xp || 0) >= 500) {
    grant('xp_500', 'Quiz Scholar', 'Earned 500+ total XP', 'graduation-cap');
  }

  return newlyEarned;
}

/**
 * Award XP, update daily streak & badges, and enqueue SM-2 flashcards for missed questions.
 */
export async function recordQuizCompletionRewards({
  userId,
  quizId,
  correctCount,
  percentage,
  evaluatedQuestions,
}) {
  if (!userId) return null;

  const user = await User.findById(userId);
  if (!user) return null;

  const today = getTodayUtcDateString();
  const yesterday = getYesterdayUtcDateString();

  if (user.lastActiveDate === today) {
    // Same day — streak stays
  } else if (user.lastActiveDate === yesterday) {
    user.streak = (user.streak || 0) + 1;
  } else {
    user.streak = 1;
  }
  user.longestStreak = Math.max(user.longestStreak || 0, user.streak);
  user.lastActiveDate = today;

  const xpEarned = 20 + correctCount * 10 + (percentage >= 80 ? 25 : 0);
  user.xp = (user.xp || 0) + xpEarned;
  user.level = calculateLevelFromXp(user.xp);

  const newBadges = buildAwardedBadges({
    user,
    percentage,
    totalAttempts: 1,
  });
  if (newBadges.length > 0) {
    user.badges.push(...newBadges);
  }
  await user.save();

  // Create SM-2 flashcards for wrong/skipped questions
  const missed = (evaluatedQuestions || []).filter(
    (q) => q.result === 'wrong' || q.result === 'skipped' || q.result === 'partial'
  );

  let flashcardsCreated = 0;
  for (const q of missed) {
    const qId = String(q._id || q.question_text.slice(0, 48));
    let answerText = '';
    if (q.question_type === 'subjective') {
      answerText = String(q.correct_answers?.[0] || '');
    } else {
      const correctIds = new Set(q.correct_answers || []);
      answerText = (q.options || [])
        .filter((o) => correctIds.has(o.id))
        .map((o) => o.text)
        .join(', ');
    }
    const back = q.reason ? `${answerText}\n\nWhy: ${q.reason}` : answerText;
    if (!q.question_text || !back.trim()) continue;

    await Flashcard.updateOne(
      { userid: userId, quizid: quizId, questionId: qId },
      {
        $setOnInsert: {
          userid: userId,
          quizid: quizId,
          questionId: qId,
          front: q.question_text,
          back,
          topic: q.topic || 'General',
          repetitions: 0,
          intervalDays: 0,
          easeFactor: 2.5,
          nextReviewAt: new Date(),
        },
      },
      { upsert: true }
    );
    flashcardsCreated++;
  }

  return {
    xpEarned,
    xp: user.xp,
    level: user.level,
    streak: user.streak,
    newBadges,
    flashcardsCreated,
  };
}
