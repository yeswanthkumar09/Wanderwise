import mongoose from 'mongoose';
import { mediaItemSchema } from '../../destinations/mediaItem.schema.js';
import {
  KNOWLEDGE_PUBLICATION_STATUSES,
  sourceMetadataSchema,
} from './provenance.schema.js';

export const ATTRACTION_CATEGORIES = Object.freeze([
  'NATURE',
  'HISTORICAL',
  'RELIGIOUS',
  'CULTURAL',
  'ADVENTURE',
  'WILDLIFE',
  'MUSEUM',
  'VIEWPOINT',
  'BEACH',
  'OTHER',
]);

const attractionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 160 },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      maxlength: 180,
    },
    destinationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Destination',
      required: true,
      index: true,
    },
    shortDescription: { type: String, required: true, trim: true, minlength: 10, maxlength: 320 },
    description: { type: String, required: true, trim: true, minlength: 20, maxlength: 4000 },
    category: {
      type: String,
      enum: ATTRACTION_CATEGORIES,
      required: true,
    },
    activityTags: { type: [String], default: [] },
    coordinates: {
      latitude: { type: Number, min: -90, max: 90, default: null },
      longitude: { type: Number, min: -180, max: 180, default: null },
    },
    address: { type: String, trim: true, maxlength: 300, default: '' },
    imageAssets: { type: [mediaItemSchema], default: [] },
    accessibilityInformation: { type: String, trim: true, maxlength: 600, default: '' },
    recommendedVisitDuration: { type: String, trim: true, maxlength: 120, default: '' },
    recommendedSeasons: { type: [String], default: [] },
    visitorPreparationTips: { type: [String], default: [] },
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
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    publishedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

attractionSchema.index({ destinationId: 1, publicationStatus: 1, category: 1 });
attractionSchema.index({ publicationStatus: 1, category: 1, activityTags: 1 });

export const Attraction = mongoose.model('Attraction', attractionSchema);
