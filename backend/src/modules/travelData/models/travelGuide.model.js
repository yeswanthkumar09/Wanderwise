import mongoose from 'mongoose';
import { mediaItemSchema } from '../../destinations/mediaItem.schema.js';
import {
  KNOWLEDGE_PUBLICATION_STATUSES,
  sourceMetadataSchema,
} from './provenance.schema.js';

export const GUIDE_CATEGORIES = Object.freeze([
  'BEFORE_YOU_TRAVEL',
  'LOCAL_TRANSPORTATION',
  'LOCAL_CULTURE',
  'SAFETY_AND_PREPARATION',
  'ACCESSIBILITY',
  'RESPONSIBLE_TOURISM',
  'FOOD_AND_EXPERIENCES',
]);

const travelGuideSchema = new mongoose.Schema(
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
    category: {
      type: String,
      enum: GUIDE_CATEGORIES,
      required: true,
    },
    content: { type: String, required: true, trim: true, minlength: 20, maxlength: 8000 },
    preparationTips: { type: [String], default: [] },
    localTravelInformation: { type: String, trim: true, maxlength: 2000, default: '' },
    safetyInformation: { type: String, trim: true, maxlength: 2000, default: '' },
    accessibilityInformation: { type: String, trim: true, maxlength: 1500, default: '' },
    seasonalInformation: { type: String, trim: true, maxlength: 1500, default: '' },
    coverImage: { type: mediaItemSchema, default: null },
    imageAssets: { type: [mediaItemSchema], default: [] },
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
    lastVerifiedAt: { type: Date, default: null },
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    publishedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

travelGuideSchema.index({ destinationId: 1, publicationStatus: 1, category: 1 });

export const TravelGuide = mongoose.model('TravelGuide', travelGuideSchema);
