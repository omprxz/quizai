import mongoose from 'mongoose';

const optionSchema = new mongoose.Schema({
  id: {
    type: Number,
    required: true,
  },
  text: {
    type: String,
    required: true,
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
    required: true,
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
  reason: {
    type: String,
    default: '',
  },
  topic: {
    type: String,
    default: '',
  },
  rubric: {
    type: String,
    default: '',
  },
});

const quizSchema = new mongoose.Schema(
  {
    userid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    visibility: {
      type: String,
      enum: ['public', 'private'],
      default: 'private',
    },
    title: {
      type: String,
      trim: true,
      maxlength: 250,
    },
    description: {
      type: String,
      required: true,
      maxlength: 5000,
    },
    type: {
      type: [String],
      default: ['single_correct'],
      required: true,
    },
    level: {
      type: String,
      default: 'Medium',
    },
    category: {
      type: String,
      default: 'general_knowledge',
    },
    duration: {
      type: Number,
      min: 30,
      max: 36000,
      default: null,
    },
    passing_score: {
      type: Number,
      min: 0,
      max: 100,
      default: null,
    },
    shuffle_question: {
      type: Boolean,
      required: true,
      default: false,
    },
    shuffle_option: {
      type: Boolean,
      required: true,
      default: false,
    },
    language: {
      type: String,
      required: true,
      default: 'English',
    },
    total_questions: {
      type: Number,
      min: 1,
      max: 50,
      required: true,
    },
    theme: {
      type: String,
      required: true,
      default: 'quizai',
    },
    aiMeta: {
      provider: { type: String, default: null },
      model: { type: String, default: null },
      attempts: { type: Number, default: 0 },
    },
    questions: [questionSchema],
  },
  {
    timestamps: true,
  }
);

quizSchema.index({ userid: 1, updatedAt: -1 });
quizSchema.index({ visibility: 1, createdAt: -1 });
quizSchema.index({ category: 1, visibility: 1 });
quizSchema.index({ createdAt: -1 });

const Quiz = mongoose.models.Quiz || mongoose.model('Quiz', quizSchema);

export default Quiz;
