import mongoose from 'mongoose';

const aiToolExecutionSchema = new mongoose.Schema(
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
    category: {
      type: String,
      enum: ['READ', 'WRITE'],
      required: true,
    },
    status: {
      type: String,
      enum: ['SUCCESS', 'REJECTED', 'FAILED', 'PENDING_CONFIRMATION'],
      required: true,
    },
    durationMs: {
      type: Number,
      default: 0,
    },
    errorCode: {
      type: String,
      maxlength: 80,
      default: null,
    },
    sourceType: {
      type: String,
      maxlength: 80,
      default: 'WANDERWISE_INTERNAL',
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

aiToolExecutionSchema.index({ userId: 1, createdAt: -1 });

export const AIToolExecution =
  mongoose.models.AIToolExecution ||
  mongoose.model('AIToolExecution', aiToolExecutionSchema);
