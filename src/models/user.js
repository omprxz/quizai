import mongoose from 'mongoose';

const OAuthAccountSchema = new mongoose.Schema(
  {
    provider: { type: String, required: true },
    providerAccountId: { type: String, required: true },
    linkedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const BadgeSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true },
    description: { type: String, default: '' },
    icon: { type: String, default: 'award' },
    earnedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const UserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    image: {
      type: String,
      default: null,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    emailVerified: {
      type: Date,
      default: null,
    },
    password: {
      type: String,
      default: null,
      select: false,
    },
    oauthAccounts: {
      type: [OAuthAccountSchema],
      default: [],
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
    },
    // Gamification fields
    xp: {
      type: Number,
      default: 0,
      min: 0,
    },
    level: {
      type: Number,
      default: 1,
      min: 1,
    },
    streak: {
      type: Number,
      default: 0,
      min: 0,
    },
    longestStreak: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastActiveDate: {
      type: String,
      default: null,
    },
    badges: {
      type: [BadgeSchema],
      default: [],
    },
    leaderboardOptIn: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

UserSchema.index({ xp: -1, leaderboardOptIn: 1 });
UserSchema.index({ 'oauthAccounts.provider': 1, 'oauthAccounts.providerAccountId': 1 });

const User = mongoose.models.User || mongoose.model('User', UserSchema);

export default User;
