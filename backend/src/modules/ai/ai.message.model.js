import mongoose from 'mongoose';

export const AI_MESSAGE_ROLES = Object.freeze({
  USER: 'user',
  ASSISTANT: 'assistant',
  SYSTEM: 'system',
  TOOL: 'tool',
});

const sourceSchema = new mongoose.Schema(
  {
    sourceName: { type: String, required: true, maxlength: 120 },
    sourceType: {
      type: String,
      enum: [
        'WANDERWISE_INTERNAL',
        'RAG_KNOWLEDGE',
        'EXTERNAL_API',
        'ALGORITHMIC_ESTIMATE',
        'MODEL_SUGGESTION',
      ],
      required: true,
    },
    sourceReference: { type: String, maxlength: 240, default: '' },
    retrievedAt: { type: String, default: '' },
    freshness: {
      type: String,
      enum: ['LIVE', 'CACHED', 'ESTIMATED', 'STATIC', 'UNAVAILABLE'],
      default: 'LIVE',
    },
    verificationStatus: { type: String, maxlength: 40, default: '' },
    isEstimate: { type: Boolean, default: false },
    lastVerifiedAt: { type: String, default: '' },
    metadata: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { _id: false }
);

const toolCallSummarySchema = new mongoose.Schema(
  {
    toolName: { type: String, required: true },
    status: {
      type: String,
      enum: ['SUCCESS', 'PENDING_CONFIRMATION', 'REJECTED', 'FAILED'],
      required: true,
    },
    executionTimeMs: { type: Number, default: 0 },
    summary: { type: String, maxlength: 500, default: '' },
  },
  { _id: false }
);

const aiMessageSchema = new mongoose.Schema(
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
    role: {
      type: String,
      enum: Object.values(AI_MESSAGE_ROLES),
      required: true,
    },
    content: {
      type: String,
      required: true,
      maxlength: 30000,
    },
    structuredBlocks: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    sources: {
      type: [sourceSchema],
      default: [],
    },
    toolCalls: {
      type: [toolCallSummarySchema],
      default: [],
    },
    pendingActions: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'AIActionProposal',
      },
    ],
    metadata: {
      provider: { type: String, default: '' },
      model: { type: String, default: '' },
      isSimulated: { type: Boolean, default: false },
      tokenUsage: {
        promptTokens: { type: Number, default: 0 },
        completionTokens: { type: Number, default: 0 },
        totalTokens: { type: Number, default: 0 },
      },
      latencyMs: { type: Number, default: 0 },
      fallbackUsed: { type: Boolean, default: false },
    },
  },
  {
    timestamps: true,
  }
);

aiMessageSchema.index({ conversationId: 1, createdAt: 1 });

export const AIMessage =
  mongoose.models.AIMessage || mongoose.model('AIMessage', aiMessageSchema);
