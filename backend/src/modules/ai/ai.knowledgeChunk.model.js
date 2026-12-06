import mongoose from 'mongoose';

export const KNOWLEDGE_SOURCE_TYPES = Object.freeze({
  PLATFORM_DOC: 'PLATFORM_DOC',
  DESTINATION_GUIDE: 'DESTINATION_GUIDE',
  ATTRACTION: 'ATTRACTION',
  ACTIVITY: 'ACTIVITY',
  TRAVEL_GUIDE: 'TRAVEL_GUIDE',
  DESTINATION_BUDGET: 'DESTINATION_BUDGET',
  SAMPLE_ITINERARY: 'SAMPLE_ITINERARY',
  TRAVEL_TIP: 'TRAVEL_TIP',
  POLICY: 'POLICY',
  FAQ: 'FAQ',
  EXTERNAL_VERIFIED: 'EXTERNAL_VERIFIED',
});

export const KNOWLEDGE_ACCESS_SCOPES = Object.freeze({
  PUBLIC: 'PUBLIC',
  AUTHENTICATED: 'AUTHENTICATED',
});

const aiKnowledgeChunkSchema = new mongoose.Schema(
  {
    documentId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
      index: true,
    },
    chunkIndex: {
      type: Number,
      required: true,
      min: 0,
    },
    chunkHash: {
      type: String,
      required: true,
      maxlength: 64,
    },
    source: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    sourceType: {
      type: String,
      enum: Object.values(KNOWLEDGE_SOURCE_TYPES),
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    category: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: 60,
      default: 'GENERAL',
      index: true,
    },
    destinationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Destination',
      default: null,
      index: true,
    },
    entityType: {
      type: String,
      trim: true,
      maxlength: 60,
      default: 'PlatformDoc',
      index: true,
    },
    entityId: {
      type: String,
      trim: true,
      maxlength: 80,
      default: null,
      index: true,
    },
    verificationStatus: {
      type: String,
      trim: true,
      maxlength: 40,
      default: '',
    },
    isEstimate: {
      type: Boolean,
      default: false,
    },
    lastVerifiedAt: {
      type: Date,
      default: null,
    },
    content: {
      type: String,
      required: true,
      maxlength: 4000,
    },
    embedding: {
      type: [Number],
      default: [],
    },
    embeddingModel: {
      type: String,
      default: 'hashed_ngram_v1',
    },
    version: {
      type: Number,
      default: 1,
    },
    accessScope: {
      type: String,
      enum: Object.values(KNOWLEDGE_ACCESS_SCOPES),
      default: KNOWLEDGE_ACCESS_SCOPES.PUBLIC,
      index: true,
    },
    provenance: {
      ingestedBy: { type: String, default: 'system' },
      origin: { type: String, default: 'wanderwise' },
    },
  },
  {
    timestamps: true,
  }
);

aiKnowledgeChunkSchema.index({ documentId: 1, chunkIndex: 1 }, { unique: true });
aiKnowledgeChunkSchema.index({ title: 'text', content: 'text', category: 'text' });

export const AIKnowledgeChunk =
  mongoose.models.AIKnowledgeChunk ||
  mongoose.model('AIKnowledgeChunk', aiKnowledgeChunkSchema);
