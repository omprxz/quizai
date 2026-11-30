import mongoose from 'mongoose';
import connectDb from '@/lib/db';
import Flashcard from '@/models/flashcard';
import Quiz from '@/models/quiz';
import { requireSessionUser } from '@/lib/authSession';
import { apiSuccess, handleApiError } from '@/lib/errors';
import logger from '@/lib/logger';

export async function GET(req) {
  try {
    const sessionUser = await requireSessionUser();
    await connectDb();

    const url = new URL(req.url);
    const dueOnly = url.searchParams.get('due') === 'true';
    const includeHistory = url.searchParams.get('includeHistory') === 'true';
    const quizIdParam = url.searchParams.get('quizId');
    const topicParam = url.searchParams.get('topic');

    const userObjectId = new mongoose.Types.ObjectId(sessionUser.id);
    const now = new Date();

    const query = {
      userid: userObjectId,
      ...(dueOnly ? { nextReviewAt: { $lte: now } } : {}),
    };

    if (quizIdParam && mongoose.Types.ObjectId.isValid(quizIdParam)) {
      query.quizid = new mongoose.Types.ObjectId(quizIdParam);
    } else if (topicParam) {
      query.topic = topicParam;
    }

    const [cards, dueCount, totalCount] = await Promise.all([
      Flashcard.find(query).sort({ nextReviewAt: 1, createdAt: -1 }).limit(200).lean(),
      Flashcard.countDocuments({ userid: userObjectId, nextReviewAt: { $lte: now } }),
      Flashcard.countDocuments({ userid: userObjectId }),
    ]);

    if (!includeHistory) {
      return apiSuccess({
        cards,
        dueCount,
        totalCount,
      });
    }

    const allCards = await Flashcard.find({ userid: userObjectId })
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();

    const quizIds = Array.from(
      new Set(allCards.map((c) => (c.quizid ? String(c.quizid) : null)).filter(Boolean))
    );

    const quizDocs = quizIds.length
      ? await Quiz.find({ _id: { $in: quizIds } })
          .select('title category createdAt')
          .lean()
      : [];

    const quizMap = new Map(quizDocs.map((q) => [String(q._id), q]));
    const deckMap = new Map();

    for (const card of allCards) {
      const qid = card.quizid ? String(card.quizid) : null;
      const quizInfo = qid ? quizMap.get(qid) : null;
      const key = qid ? `quiz:${qid}` : `topic:${card.topic || 'General'}`;

      if (!deckMap.has(key)) {
        deckMap.set(key, {
          id: key,
          quizId: qid,
          title: quizInfo?.title || card.topic || 'General Study Set',
          topic: card.topic || quizInfo?.category || 'General',
          totalCards: 0,
          dueCards: 0,
          masteredCards: 0,
          createdAt: card.createdAt,
          cards: [],
        });
      }

      const deck = deckMap.get(key);
      deck.totalCards += 1;
      if (new Date(card.nextReviewAt) <= now) {
        deck.dueCards += 1;
      }
      if ((card.repetitions || 0) >= 3) {
        deck.masteredCards += 1;
      }
      if (new Date(card.createdAt) > new Date(deck.createdAt)) {
        deck.createdAt = card.createdAt;
      }
      deck.cards.push(card);
    }

    const decks = Array.from(deckMap.values()).sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
    );

    return apiSuccess({
      cards,
      dueCount,
      totalCount,
      decks,
    });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
