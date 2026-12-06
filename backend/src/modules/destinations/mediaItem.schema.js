import mongoose from 'mongoose';
import {
  MEDIA_SOURCE_TYPES,
  MEDIA_VERIFICATION_STATUSES,
} from './mediaAsset.model.js';

/**
 * Lightweight embedded media reference pointing to authoritative MediaAsset records.
 */
export const mediaItemSchema = new mongoose.Schema(
  {
    assetId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MediaAsset',
      default: null,
    },
    url: { type: String, required: true, trim: true, maxlength: 1000 },
    publicId: { type: String, trim: true, maxlength: 255, default: '' },
    altText: { type: String, trim: true, maxlength: 240, default: '' },
    caption: { type: String, trim: true, maxlength: 400, default: '' },
    sourceType: {
      type: String,
      enum: MEDIA_SOURCE_TYPES,
      default: 'PROVIDER_UPLOAD',
    },
    attribution: { type: String, trim: true, maxlength: 300, default: '' },
    license: { type: String, trim: true, maxlength: 160, default: '' },
    verificationStatus: {
      type: String,
      enum: MEDIA_VERIFICATION_STATUSES,
      default: 'UNVERIFIED',
    },
    order: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

/**
 * Strips REJECTED images before returning public destination, attraction, or listing payloads.
 */
export function filterPublicMediaItems(items) {
  if (!Array.isArray(items)) return [];
  return items
    .filter((item) => item && item.url && item.verificationStatus !== 'REJECTED')
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export function sanitizePublicCoverImage(coverImage) {
  if (!coverImage || !coverImage.url || coverImage.verificationStatus === 'REJECTED') {
    return null;
  }
  return coverImage;
}
