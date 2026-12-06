import mongoose from 'mongoose';
import { mediaItemSchema } from '../destinations/mediaItem.schema.js';

export const LISTING_CATEGORIES = Object.freeze([
  'ACCOMMODATION',
  'GUIDED_TOURS',
  'LOCAL_EXPERIENCES',
  'TRANSPORTATION_SERVICES',
  'TRAVEL_PACKAGES',
  'ADVENTURE_ACTIVITIES',
  'OTHER_TRAVEL_SERVICES',
]);

export const PRICING_UNITS = Object.freeze([
  'PER_PERSON',
  'PER_GROUP',
  'PER_NIGHT',
  'PER_DAY',
  'FLAT',
]);

export const PRICING_TYPES = Object.freeze(['ESTIMATED', 'FIXED']);

export const PACKAGE_TYPES = Object.freeze(['FIXED_DEPARTURE', 'FLEXIBLE']);

export const LISTING_STATUSES = Object.freeze({
  DRAFT: 'DRAFT',
  PENDING_REVIEW: 'PENDING_REVIEW',
  PUBLISHED: 'PUBLISHED',
  REJECTED: 'REJECTED',
  SUSPENDED: 'SUSPENDED',
  ARCHIVED: 'ARCHIVED',
});

const reviewHistorySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true },
    fromStatus: { type: String, required: true, trim: true },
    toStatus: { type: String, required: true, trim: true },
    reason: { type: String, trim: true, maxlength: 500, default: '' },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    actorRole: { type: String, required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const packageItineraryDaySchema = new mongoose.Schema(
  {
    dayNumber: { type: Number, required: true, min: 1, max: 90 },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    activities: { type: [String], default: [] },
    attractionIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Attraction' }],
    suggestedDuration: { type: String, trim: true, maxlength: 100, default: '' },
    location: { type: String, trim: true, maxlength: 160, default: '' },
    providerNotes: { type: String, trim: true, maxlength: 600, default: '' },
    images: { type: [mediaItemSchema], default: [] },
  },
  { _id: false }
);

const departureScheduleSchema = new mongoose.Schema(
  {
    scheduleId: {
      type: String,
      required: true,
      default: () => new mongoose.Types.ObjectId().toString(),
    },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    capacity: { type: Number, required: true, min: 1, max: 200 },
    minGroupSize: { type: Number, min: 1, max: 100, default: 1 },
    priceOverride: {
      amount: { type: Number, min: 0, max: 1000000, default: null },
      currency: { type: String, trim: true, uppercase: true, maxlength: 3, default: '' },
    },
    notes: { type: String, trim: true, maxlength: 300, default: '' },
  },
  { _id: false }
);

const travelPackageDetailsSchema = new mongoose.Schema(
  {
    packageType: { type: String, enum: PACKAGE_TYPES, required: true },
    durationDays: { type: Number, required: true, min: 1, max: 90 },
    durationNights: { type: Number, required: true, min: 0, max: 90 },
    travelStyle: { type: String, trim: true, maxlength: 80, default: '' },
    activityCategories: { type: [String], default: [] },
    itinerary: { type: [packageItineraryDaySchema], default: [] },
    departureSchedules: { type: [departureScheduleSchema], default: [] },
    flexibleDatePolicy: {
      minAdvanceDays: { type: Number, min: 0, max: 365, default: 2 },
      blackoutDates: { type: [Date], default: [] },
      allowedMonths: { type: [String], default: [] },
      notes: { type: String, trim: true, maxlength: 600, default: '' },
    },
    accommodationDetails: { type: String, trim: true, maxlength: 1200, default: '' },
    transportationDetails: { type: String, trim: true, maxlength: 1200, default: '' },
    accommodationImages: { type: [mediaItemSchema], default: [] },
    activityImages: { type: [mediaItemSchema], default: [] },
    inclusions: { type: [String], default: [] },
    exclusions: { type: [String], default: [] },
    requirements: { type: [String], default: [] },
    cancellationPolicy: { type: String, trim: true, maxlength: 1200, default: '' },
    groupSize: {
      min: { type: Number, min: 1, max: 100, default: 1 },
      max: { type: Number, min: 1, max: 200, default: null },
    },
    pricingDetails: {
      amount: { type: Number, min: 0, max: 1000000, default: null },
      currency: { type: String, trim: true, uppercase: true, maxlength: 3, default: 'INR' },
      unit: { type: String, enum: PRICING_UNITS, default: 'PER_PERSON' },
      includesSummary: { type: String, trim: true, maxlength: 400, default: '' },
      excludesSummary: { type: String, trim: true, maxlength: 400, default: '' },
      isIndicative: { type: Boolean, default: false },
      lastUpdatedAt: { type: Date, default: Date.now },
    },
  },
  { _id: false }
);

const marketplaceListingSchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    sellerProfileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SellerProfile',
      required: true,
    },

    // Basic Details
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 160 },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      maxlength: 180,
    },
    shortDescription: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 320,
    },
    detailedDescription: {
      type: String,
      required: true,
      trim: true,
      minlength: 20,
      maxlength: 6000,
    },
    category: {
      type: String,
      enum: LISTING_CATEGORIES,
      required: true,
    },
    subcategory: { type: String, trim: true, maxlength: 80, default: '' },
    serviceLocation: {
      country: { type: String, required: true, trim: true, maxlength: 100 },
      state: { type: String, trim: true, maxlength: 100, default: '' },
      city: { type: String, required: true, trim: true, maxlength: 100 },
      meetingPoint: { type: String, trim: true, maxlength: 240, default: '' },
    },
    destinationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Destination',
      default: null,
    },

    // Service Information
    serviceDuration: {
      value: { type: Number, min: 1, max: 365, default: null },
      unit: { type: String, enum: ['HOURS', 'DAYS'], default: 'HOURS' },
    },
    groupCapacity: {
      min: { type: Number, min: 1, max: 100, default: 1 },
      max: { type: Number, min: 1, max: 100, default: null },
    },
    includedServices: { type: [String], default: [] },
    excludedServices: { type: [String], default: [] },
    requirements: { type: [String], default: [] },
    importantInformation: { type: String, trim: true, maxlength: 1200, default: '' },
    cancellationInformation: { type: String, trim: true, maxlength: 800, default: '' },

    // Pricing (explicitly distinguishes ESTIMATED vs FIXED)
    pricing: {
      amount: { type: Number, required: true, min: 0, max: 1000000 },
      currency: {
        type: String,
        required: true,
        trim: true,
        uppercase: true,
        length: 3,
        default: 'USD',
      },
      unit: { type: String, enum: PRICING_UNITS, required: true, default: 'PER_PERSON' },
      description: { type: String, trim: true, maxlength: 240, default: '' },
      pricingType: {
        type: String,
        enum: PRICING_TYPES,
        required: true,
        default: 'ESTIMATED',
      },
      lastReviewedAt: { type: Date, default: Date.now },
    },

    // Media
    coverImage: { type: mediaItemSchema, default: null },
    gallery: { type: [mediaItemSchema], default: [] },

    // Structured Travel Package Details (when category === 'TRAVEL_PACKAGES')
    packageDetails: { type: travelPackageDetailsSchema, default: null },

    // Moderation & Lifecycle
    status: {
      type: String,
      enum: Object.values(LISTING_STATUSES),
      default: LISTING_STATUSES.DRAFT,
      required: true,
    },
    moderationReason: { type: String, trim: true, maxlength: 500, default: '' },
    moderatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    moderatedAt: { type: Date, default: null },
    publishedAt: { type: Date, default: null },
    reviewHistory: { type: [reviewHistorySchema], default: [] },

    // Real recorded view count (starts at 0, incremented only on actual public detail views)
    viewCount: { type: Number, default: 0, min: 0 },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

marketplaceListingSchema.index({ status: 1, category: 1, publishedAt: -1 });
marketplaceListingSchema.index({
  status: 1,
  'serviceLocation.country': 1,
  'serviceLocation.city': 1,
});
marketplaceListingSchema.index({ status: 1, destinationId: 1 });
marketplaceListingSchema.index({
  status: 1,
  category: 1,
  'packageDetails.packageType': 1,
  'packageDetails.durationDays': 1,
});
marketplaceListingSchema.index({ status: 1, 'packageDetails.departureSchedules.startDate': 1 });
marketplaceListingSchema.index({ sellerId: 1, status: 1, updatedAt: -1 });
marketplaceListingSchema.index({
  title: 'text',
  shortDescription: 'text',
  'serviceLocation.country': 'text',
  'serviceLocation.city': 'text',
});

export const MarketplaceListing = mongoose.model(
  'MarketplaceListing',
  marketplaceListingSchema
);
