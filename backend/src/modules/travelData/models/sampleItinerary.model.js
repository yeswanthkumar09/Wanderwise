import mongoose from 'mongoose';
import { mediaItemSchema } from '../../destinations/mediaItem.schema.js';
import {
  KNOWLEDGE_PUBLICATION_STATUSES,
  sourceMetadataSchema,
} from './provenance.schema.js';
import { BUDGET_LEVELS } from './destinationBudget.model.js';

const sampleDaySchema = new mongoose.Schema(
  {
    dayNumber: { type: Number, required: true, min: 1, max: 60 },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    activities: { type: [String], default: [] },
    attractionIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Attraction' }],
    suggestedDuration: { type: String, trim: true, maxlength: 100, default: '' },
    travelNotes: { type: String, trim: true, maxlength: 800, default: '' },
    image: { type: mediaItemSchema, default: null },
  },
  { _id: false }
);

const sampleItinerarySchema = new mongoose.Schema(
  {
    destinationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Destination',
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 180 },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      maxlength: 200,
    },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 2500 },
    durationDays: { type: Number, required: true, min: 1, max: 60 },
    durationNights: { type: Number, required: true, min: 0, max: 60 },
    travelStyle: { type: String, trim: true, maxlength: 80, default: 'BALANCED' },
    activityTags: { type: [String], default: [] },
    budgetLevel: {
      type: String,
      enum: BUDGET_LEVELS,
      default: 'MODERATE',
    },
    coverImage: { type: mediaItemSchema, default: null },
    days: { type: [sampleDaySchema], default: [] },
    sourceMetadata: {
      type: sourceMetadataSchema,
      default: () => ({ sourceType: 'CURATED', verificationStatus: 'UNVERIFIED' }),
    },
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

sampleItinerarySchema.index({ destinationId: 1, publicationStatus: 1, durationDays: 1 });

export const SampleItinerary = mongoose.model('SampleItinerary', sampleItinerarySchema);
