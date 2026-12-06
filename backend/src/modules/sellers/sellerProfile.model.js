import mongoose from 'mongoose';
import { SELLER_APPLICATION_STATUSES } from '../users/user.model.js';

export const BUSINESS_TYPES = Object.freeze([
  'TOUR_OPERATOR',
  'ACCOMMODATION_HOST',
  'LOCAL_GUIDE',
  'TRANSPORT_PROVIDER',
  'TRAVEL_AGENCY',
  'EXPERIENCE_CREATOR',
  'OTHER',
]);

export const VERIFICATION_DOC_TYPES = Object.freeze([
  'BUSINESS_REGISTRATION',
  'TOURISM_LICENSE',
  'TAX_CERTIFICATE',
  'INSURANCE_PROOF',
  'IDENTITY_AUTHORIZATION',
]);

const mediaRefSchema = new mongoose.Schema(
  {
    publicId: { type: String, required: true, trim: true, maxlength: 255 },
    url: { type: String, required: true, trim: true, maxlength: 1000 },
    altText: { type: String, trim: true, maxlength: 240, default: '' },
  },
  { _id: false }
);

const verificationDocumentSchema = new mongoose.Schema(
  {
    documentType: {
      type: String,
      enum: VERIFICATION_DOC_TYPES,
      required: true,
    },
    originalFilename: { type: String, required: true, trim: true, maxlength: 200 },
    mimeType: { type: String, required: true, trim: true },
    bytes: { type: Number, required: true, min: 1 },
    publicId: { type: String, required: true, trim: true, maxlength: 255 },
    provider: { type: String, enum: ['cloudinary', 'mock'], required: true },
    notes: { type: String, trim: true, maxlength: 300, default: '' },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const sellerProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },

    // Business Information
    businessName: { type: String, trim: true, maxlength: 140, default: '' },
    businessDescription: { type: String, trim: true, maxlength: 2500, default: '' },
    businessType: {
      type: String,
      enum: [...BUSINESS_TYPES, ''],
      default: '',
    },
    contactEmail: { type: String, trim: true, lowercase: true, maxlength: 254, default: '' },
    contactPhone: { type: String, trim: true, maxlength: 40, default: '' },
    website: { type: String, trim: true, maxlength: 300, default: '' },
    businessAddress: { type: String, trim: true, maxlength: 300, default: '' },
    country: { type: String, trim: true, maxlength: 100, default: '' },
    state: { type: String, trim: true, maxlength: 100, default: '' },
    city: { type: String, trim: true, maxlength: 100, default: '' },

    // Verification (Private documents never exposed publicly)
    verificationStatus: {
      type: String,
      enum: [
        'UNSUBMITTED',
        SELLER_APPLICATION_STATUSES.PENDING_VERIFICATION,
        SELLER_APPLICATION_STATUSES.VERIFIED,
        SELLER_APPLICATION_STATUSES.REJECTED,
      ],
      default: 'UNSUBMITTED',
      required: true,
    },
    submittedDocuments: {
      type: [verificationDocumentSchema],
      default: [],
    },
    submittedAt: { type: Date, default: null },
    reviewedAt: { type: Date, default: null },
    reviewerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: '' },

    // Public Business Profile
    logo: { type: mediaRefSchema, default: null },
    coverImage: { type: mediaRefSchema, default: null },
    serviceCategories: { type: [String], default: [] },
    supportedRegions: { type: [String], default: [] },
    languages: { type: [String], default: [] },
    profileCompleted: { type: Boolean, default: false },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

sellerProfileSchema.pre('save', function computeProfileCompletion(next) {
  this.profileCompleted = Boolean(
    this.businessName &&
      this.businessDescription &&
      this.businessType &&
      this.contactEmail &&
      this.country &&
      this.city
  );
  next();
});

sellerProfileSchema.index({ verificationStatus: 1, updatedAt: -1 });
sellerProfileSchema.index({ country: 1, city: 1 });

export const SellerProfile = mongoose.model('SellerProfile', sellerProfileSchema);
