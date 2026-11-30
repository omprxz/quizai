import mongoose from 'mongoose';

const FlashcardSchema = new mongoose.Schema(
  {
    userid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    quizid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Quiz',
      default: null,
    },
    questionId: {
      type: String,
      required: true,
    },
    front: {
      type: String,
      required: true,
    },
    back: {
      type: String,
      required: true,
    },
    topic: {
      type: String,
      default: 'General',
    },
    // SM-2 spaced repetition state
    repetitions: {
      type: Number,
      default: 0,
      min: 0,
    },
    intervalDays: {
      type: Number,
      default: 0,
      min: 0,
    },
    easeFactor: {
      type: Number,
      default: 2.5,
      min: 1.3,
    },
    nextReviewAt: {
      type: Date,
      default: Date.now,
    },
    lastReviewedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

FlashcardSchema.index({ userid: 1, nextReviewAt: 1 });
FlashcardSchema.index({ userid: 1, quizid: 1, questionId: 1 }, { unique: true });

const Flashcard = mongoose.models.Flashcard || mongoose.model('Flashcard', FlashcardSchema);

export default Flashcard;
