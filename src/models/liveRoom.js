import mongoose from 'mongoose';

const PlayerAnswerSchema = new mongoose.Schema(
  {
    questionIndex: { type: Number, required: true },
    selected: [{ type: mongoose.Schema.Types.Mixed }],
    isCorrect: { type: Boolean, default: false },
    pointsAwarded: { type: Number, default: 0 },
    answeredAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const PlayerSchema = new mongoose.Schema(
  {
    playerId: { type: String, required: true },
    nickname: { type: String, required: true, trim: true, maxlength: 32 },
    score: { type: Number, default: 0 },
    streak: { type: Number, default: 0 },
    joinedAt: { type: Date, default: Date.now },
    answers: { type: [PlayerAnswerSchema], default: [] },
  },
  { _id: false }
);

const LiveRoomSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    hostId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    quizId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Quiz',
      required: true,
    },
    status: {
      type: String,
      enum: ['lobby', 'question', 'reveal', 'finished'],
      default: 'lobby',
    },
    currentQuestionIndex: {
      type: Number,
      default: 0,
      min: 0,
    },
    questionStartedAt: {
      type: Date,
      default: null,
    },
    questionDurationSec: {
      type: Number,
      default: 20,
      min: 5,
      max: 120,
    },
    players: {
      type: [PlayerSchema],
      default: [],
    },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  },
  {
    timestamps: true,
  }
);

LiveRoomSchema.index({ hostId: 1, createdAt: -1 });
LiveRoomSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const LiveRoom = mongoose.models.LiveRoom || mongoose.model('LiveRoom', LiveRoomSchema);

export default LiveRoom;
