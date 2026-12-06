import mongoose from 'mongoose';

const verificationChallengeSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    codeHash: {
      type: String,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    maxAttempts: {
      type: Number,
      default: 5,
    },
    usedAt: {
      type: Date,
      default: null,
    },
    invalidatedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

// TTL index automatically purges expired verification challenges
verificationChallengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
verificationChallengeSchema.index({ userId: 1, createdAt: -1 });

export const EmailVerificationChallenge = mongoose.model(
  'EmailVerificationChallenge',
  verificationChallengeSchema
);
