import mongoose from 'mongoose';

const optionSchema = new mongoose.Schema({
  id: {
    type: Number,
    required: true,
  },
  text: {
    type: String,
  },
});

const questionSchema = new mongoose.Schema({
  question_type: {
    type: String,
    enum: ['single_correct', 'multi_correct', 'subjective'],
    required: true,
  },
  question_text: {
    type: String,
  },
  options: {
    type: [optionSchema],
    default: [],
  },
  correct_answers: [
    {
      type: mongoose.Schema.Types.Mixed,
    },
  ],
  selected_answers: [
    {
      type: mongoose.Schema.Types.Mixed,
      default: [],
    },
  ],
  result: {
    type: String,
    enum: ['correct', 'wrong', 'skipped', 'partial'],
    default: 'skipped',
  },
  reason: {
    type: String,
    default: '',
  },
  topic: {
    type: String,
    default: '',
  },
  // AI & teacher subjective grading fields (0..10 scale)
  aiScore: {
    type: Number,
    min: 0,
    max: 10,
    default: null,
  },
  teacherScore: {
    type: Number,
    min: 0,
    max: 10,
    default: null,
  },
  finalScore: {
    type: Number,
    min: 0,
    max: 10,
    default: null,
  },
  strengths: {
    type: [String],
    default: [],
  },
  missingPoints: {
    type: [String],
    default: [],
  },
  improvedAnswer: {
    type: String,
    default: '',
  },
  gradedBy: {
    type: String,
    enum: ['ai', 'teacher', 'similarity', null],
    default: null,
  },
  timeSpentSec: {
    type: Number,
    min: 0,
    default: null,
  },
});

const coachExplanationSchema = new mongoose.Schema(
  {
    questionId: String,
    questionText: String,
    topic: String,
    explanation: String,
    tip: String,
  },
  { _id: false }
);

const responseSchema = new mongoose.Schema(
  {
    userid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    username: {
      type: String,
      default: 'Anonymous',
      trim: true,
      maxlength: 100,
    },
    quizid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Quiz',
      required: true,
    },
    questions: [questionSchema],
    correct: {
      type: Number,
      default: 0,
    },
    wrong: {
      type: Number,
      default: 0,
    },
    notAttempted: {
      type: Number,
      default: 0,
    },
    total_questions: {
      type: Number,
      required: true,
    },
    percentage: {
      type: Number,
      default: 0,
    },
    passing_score: {
      type: Number,
      default: null,
    },
    timeTaken: {
      type: Number,
      default: 0,
    },
    coachAnalysis: {
      summary: { type: String, default: '' },
      weakTopics: { type: [String], default: [] },
      explanations: { type: [coachExplanationSchema], default: [] },
      generatedAt: { type: Date, default: null },
      model: { type: String, default: null },
    },
  },
  {
    timestamps: true,
  }
);

responseSchema.index({ quizid: 1, createdAt: -1 });
responseSchema.index({ userid: 1, createdAt: -1 });
responseSchema.index({ quizid: 1, percentage: -1, timeTaken: 1 });

const Response = mongoose.models.Response || mongoose.model('Response', responseSchema);

export default Response;
