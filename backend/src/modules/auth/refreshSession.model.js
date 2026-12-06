import mongoose from 'mongoose';

export const REVOCATION_REASONS = Object.freeze({
  ROTATED: 'rotated',
  LOGOUT: 'logout',
  REUSE_DETECTED: 'reuse_detected',
  PASSWORD_RESET: 'password_reset',
  PASSWORD_CHANGE: 'password_change',
  ADMIN_ACTION: 'admin_action',
});

const refreshSessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    familyId: {
      type: String,
      required: true,
      index: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revokedReason: {
      type: String,
      enum: [null, ...Object.values(REVOCATION_REASONS)],
      default: null,
    },
    replacedByTokenHash: {
      type: String,
      default: null,
    },
    userAgent: {
      type: String,
      default: '',
      maxlength: 512,
    },
    ipAddress: {
      type: String,
      default: '',
      maxlength: 128,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// TTL index purges expired refresh sessions
refreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
refreshSessionSchema.index({ userId: 1, revokedAt: 1 });

export const RefreshSession = mongoose.model('RefreshSession', refreshSessionSchema);
