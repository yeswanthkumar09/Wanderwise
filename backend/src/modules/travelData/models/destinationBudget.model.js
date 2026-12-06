import mongoose from 'mongoose';
import {
  KNOWLEDGE_PUBLICATION_STATUSES,
  sourceMetadataSchema,
} from './provenance.schema.js';

export const BUDGET_LEVELS = Object.freeze(['BUDGET', 'MODERATE', 'LUXURY']);
export const TRAVELER_TYPES = Object.freeze(['SOLO', 'COUPLE', 'FAMILY', 'GROUP', 'BACKPACKER']);

const destinationBudgetSchema = new mongoose.Schema(
  {
    destinationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Destination',
      required: true,
      index: true,
    },
    currency: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 3,
      default: 'INR',
    },
    budgetCategory: { type: String, trim: true, maxlength: 80, default: 'GENERAL' },
    budgetLevel: {
      type: String,
      enum: BUDGET_LEVELS,
      required: true,
    },
    accommodationEstimate: { type: Number, min: 0, required: true },
    foodEstimate: { type: Number, min: 0, required: true },
    localTransportEstimate: { type: Number, min: 0, required: true },
    activitiesEstimate: { type: Number, min: 0, default: 0 },
    dailyTotalEstimate: { type: Number, min: 0, required: true },
    minimumTripDuration: { type: Number, min: 1, max: 60, default: 2 },
    maximumTripDuration: { type: Number, min: 1, max: 90, default: 5 },
    travelerType: {
      type: String,
      enum: TRAVELER_TYPES,
      default: 'SOLO',
    },
    estimationMethod: {
      type: String,
      trim: true,
      maxlength: 400,
      default: 'Indicative baseline estimate for planning reference only; not a live provider quote.',
    },
    sourceMetadata: {
      type: sourceMetadataSchema,
      default: () => ({ sourceType: 'CURATED', verificationStatus: 'UNVERIFIED' }),
    },
    isEstimate: { type: Boolean, default: true, required: true },
    lastVerifiedAt: { type: Date, default: null },
    publicationStatus: {
      type: String,
      enum: Object.values(KNOWLEDGE_PUBLICATION_STATUSES),
      default: KNOWLEDGE_PUBLICATION_STATUSES.DRAFT,
      required: true,
    },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: '', select: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    publishedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

destinationBudgetSchema.index({ destinationId: 1, publicationStatus: 1, budgetLevel: 1 });

export const DestinationBudget = mongoose.model('DestinationBudget', destinationBudgetSchema);
