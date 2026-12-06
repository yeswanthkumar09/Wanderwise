import mongoose from 'mongoose';

export const MEDIA_SOURCE_TYPES = Object.freeze([
  'CURATED_PHOTOGRAPH',
  'PROVIDER_UPLOAD',
  'AI_GENERATED',
]);

export const MEDIA_VERIFICATION_STATUSES = Object.freeze([
  'UNVERIFIED',
  'NEEDS_REVIEW',
  'VERIFIED',
  'REJECTED',
]);

const mediaAssetSchema = new mongoose.Schema(
  {
    publicId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    url: {
      type: String,
      required: true,
      trim: true,
    },
    folder: {
      type: String,
      required: true,
      trim: true,
    },
    mimeType: {
      type: String,
      required: true,
    },
    bytes: {
      type: Number,
      required: true,
      min: 1,
    },
    provider: {
      type: String,
      enum: ['cloudinary', 'mock', 'local'],
      required: true,
    },
    visibility: {
      type: String,
      enum: ['PUBLIC', 'PRIVATE'],
      default: 'PUBLIC',
      required: true,
    },
    altText: {
      type: String,
      trim: true,
      maxlength: 240,
      default: '',
    },
    caption: {
      type: String,
      trim: true,
      maxlength: 400,
      default: '',
    },
    sourceType: {
      type: String,
      enum: MEDIA_SOURCE_TYPES,
      default: 'PROVIDER_UPLOAD',
      required: true,
      index: true,
    },
    sourceUrl: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    attribution: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    license: {
      type: String,
      trim: true,
      maxlength: 160,
      default: '',
    },
    destinationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Destination',
      default: null,
      index: true,
    },
    attractionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Attraction',
      default: null,
      index: true,
    },
    verificationStatus: {
      type: String,
      enum: MEDIA_VERIFICATION_STATUSES,
      default: 'UNVERIFIED',
      required: true,
      index: true,
    },
    moderationReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

mediaAssetSchema.index({ visibility: 1, verificationStatus: 1, sourceType: 1 });
mediaAssetSchema.index({ destinationId: 1, verificationStatus: 1 });
mediaAssetSchema.index({ attractionId: 1, verificationStatus: 1 });

export const MediaAsset = mongoose.model('MediaAsset', mediaAssetSchema);
