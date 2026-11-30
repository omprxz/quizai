import mongoose from 'mongoose';

const OtpSchema = new mongoose.Schema(
  {
    tokenHash: {
      type: String,
      required: true,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    purpose: {
      type: String,
      enum: ['reset_password', 'verify_email'],
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    usedAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

OtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
OtpSchema.index({ email: 1, purpose: 1, createdAt: -1 });

const Otp = mongoose.models.Otp || mongoose.model('Otp', OtpSchema);

export default Otp;
