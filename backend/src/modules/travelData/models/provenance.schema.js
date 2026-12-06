import mongoose from 'mongoose';

export const KNOWLEDGE_SOURCE_TYPES = Object.freeze(['CURATED', 'PROVIDER', 'EXTERNAL']);

export const KNOWLEDGE_VERIFICATION_STATUSES = Object.freeze([
  'UNVERIFIED',
  'VERIFIED',
  'NEEDS_REVIEW',
]);

export const KNOWLEDGE_PUBLICATION_STATUSES = Object.freeze({
  DRAFT: 'DRAFT',
  PENDING_REVIEW: 'PENDING_REVIEW',
  PUBLISHED: 'PUBLISHED',
  REJECTED: 'REJECTED',
  ARCHIVED: 'ARCHIVED',
});

export const KNOWLEDGE_PERMITTED_TRANSITIONS = Object.freeze({
  [KNOWLEDGE_PUBLICATION_STATUSES.DRAFT]: [
    KNOWLEDGE_PUBLICATION_STATUSES.PENDING_REVIEW,
    KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
    KNOWLEDGE_PUBLICATION_STATUSES.ARCHIVED,
  ],
  [KNOWLEDGE_PUBLICATION_STATUSES.PENDING_REVIEW]: [
    KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
    KNOWLEDGE_PUBLICATION_STATUSES.REJECTED,
    KNOWLEDGE_PUBLICATION_STATUSES.ARCHIVED,
  ],
  [KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED]: [KNOWLEDGE_PUBLICATION_STATUSES.ARCHIVED],
  [KNOWLEDGE_PUBLICATION_STATUSES.REJECTED]: [
    KNOWLEDGE_PUBLICATION_STATUSES.DRAFT,
    KNOWLEDGE_PUBLICATION_STATUSES.PENDING_REVIEW,
    KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
    KNOWLEDGE_PUBLICATION_STATUSES.ARCHIVED,
  ],
  [KNOWLEDGE_PUBLICATION_STATUSES.ARCHIVED]: [KNOWLEDGE_PUBLICATION_STATUSES.DRAFT],
});

export const sourceMetadataSchema = new mongoose.Schema(
  {
    sourceType: {
      type: String,
      enum: KNOWLEDGE_SOURCE_TYPES,
      default: 'CURATED',
      required: true,
    },
    sourceName: { type: String, trim: true, maxlength: 200, default: '' },
    sourceUrl: { type: String, trim: true, maxlength: 500, default: '' },
    sourceDescription: { type: String, trim: true, maxlength: 600, default: '' },
    createdAt: { type: Date, default: Date.now },
    lastVerifiedAt: { type: Date, default: null },
    verificationStatus: {
      type: String,
      enum: KNOWLEDGE_VERIFICATION_STATUSES,
      default: 'UNVERIFIED',
      required: true,
    },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    verificationNotes: { type: String, trim: true, maxlength: 1000, default: '', select: false },
  },
  { _id: false }
);
