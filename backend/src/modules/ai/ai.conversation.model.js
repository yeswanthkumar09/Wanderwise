import mongoose from 'mongoose';

export const AI_CONVERSATION_STATUSES = Object.freeze({
  ACTIVE: 'ACTIVE',
  ARCHIVED: 'ARCHIVED',
});

const aiConversationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      trim: true,
      maxlength: 160,
      default: 'New Travel Conversation',
    },
    status: {
      type: String,
      enum: Object.values(AI_CONVERSATION_STATUSES),
      default: AI_CONVERSATION_STATUSES.ACTIVE,
      index: true,
    },
    contextMetadata: {
      activeTripId: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', default: null },
      destinationIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Destination' }],
      durationDays: { type: Number, default: null },
      budgetAmount: { type: Number, default: null },
      budgetCurrency: { type: String, trim: true, uppercase: true, maxlength: 3, default: null },
      travelerCount: { type: Number, default: null },
      interests: [{ type: String, trim: true, maxlength: 40 }],
      confirmedDecisionsSummary: { type: String, maxlength: 1000, default: '' },
    },
    memorySummary: {
      type: String,
      maxlength: 2000,
      default: '',
    },
    tokenUsage: {
      promptTokens: { type: Number, default: 0 },
      completionTokens: { type: Number, default: 0 },
      totalTokens: { type: Number, default: 0 },
    },
    lastMessageAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

aiConversationSchema.index({ userId: 1, status: 1, lastMessageAt: -1 });

export const AIConversation =
  mongoose.models.AIConversation ||
  mongoose.model('AIConversation', aiConversationSchema);
