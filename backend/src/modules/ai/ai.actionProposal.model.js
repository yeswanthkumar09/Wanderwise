import mongoose from 'mongoose';

export const AI_ACTION_STATUSES = Object.freeze({
  PENDING: 'PENDING',
  CONFIRMED: 'CONFIRMED',
  REJECTED: 'REJECTED',
  EXECUTED: 'EXECUTED',
  EXPIRED: 'EXPIRED',
  FAILED: 'FAILED',
});

const aiActionProposalSchema = new mongoose.Schema(
  {
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AIConversation',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    toolName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    summary: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    arguments: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    payloadHash: {
      type: String,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: Object.values(AI_ACTION_STATUSES),
      default: AI_ACTION_STATUSES.PENDING,
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    confirmedAt: { type: Date, default: null },
    rejectedAt: { type: Date, default: null },
    executedAt: { type: Date, default: null },
    executionResult: { type: mongoose.Schema.Types.Mixed, default: null },
    errorMessage: { type: String, maxlength: 500, default: null },
  },
  {
    timestamps: true,
  }
);

aiActionProposalSchema.index({ userId: 1, conversationId: 1, status: 1 });

export const AIActionProposal =
  mongoose.models.AIActionProposal ||
  mongoose.model('AIActionProposal', aiActionProposalSchema);
