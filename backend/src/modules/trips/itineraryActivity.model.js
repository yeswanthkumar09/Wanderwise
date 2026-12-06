import mongoose from 'mongoose';
import { SUPPORTED_CURRENCIES } from '../../utils/currency.js';

export const ACTIVITY_TYPES = Object.freeze([
  'DESTINATION',
  'ATTRACTION',
  'ACCOMMODATION',
  'RESTAURANT',
  'GUIDED_TOUR',
  'TRANSPORTATION',
  'LOCAL_EXPERIENCE',
  'CUSTOM',
]);

export const ACTIVITY_STATUSES = Object.freeze(['PENDING', 'COMPLETED', 'SKIPPED']);
export const ACTIVITY_PRIORITIES = Object.freeze(['LOW', 'MEDIUM', 'HIGH']);

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

const sourceSnapshotSchema = new mongoose.Schema(
  {
    sourceType: {
      type: String,
      enum: ['DESTINATION', 'ATTRACTION', 'LISTING', 'CUSTOM'],
      default: 'CUSTOM',
    },
    title: { type: String, trim: true, maxlength: 180, default: '' },
    subtitle: { type: String, trim: true, maxlength: 320, default: '' },
    country: { type: String, trim: true, maxlength: 100, default: '' },
    city: { type: String, trim: true, maxlength: 100, default: '' },
    category: { type: String, trim: true, maxlength: 80, default: '' },
    slug: { type: String, trim: true, maxlength: 180, default: '' },
    coverImageUrl: { type: String, trim: true, maxlength: 1000, default: '' },
    pricingAmount: { type: Number, default: null },
    pricingCurrency: { type: String, trim: true, maxlength: 3, default: '' },
    pricingUnit: { type: String, trim: true, maxlength: 40, default: '' },
    pricingType: { type: String, trim: true, maxlength: 40, default: '' },
    disclaimer: { type: String, trim: true, maxlength: 240, default: '' },
  },
  { _id: false }
);

const itineraryActivitySchema = new mongoose.Schema(
  {
    tripId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Trip',
      required: true,
      index: true,
    },
    dayId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ItineraryDay',
      default: null,
    },
    dayNumber: {
      type: Number,
      default: null,
      min: 1,
    },
    isUnscheduledOutOfRange: {
      type: Boolean,
      default: false,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 160,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    activityType: {
      type: String,
      enum: ACTIVITY_TYPES,
      required: true,
      default: 'CUSTOM',
    },
    startTime: {
      type: String,
      trim: true,
      match: TIME_REGEX,
      default: null,
    },
    endTime: {
      type: String,
      trim: true,
      match: TIME_REGEX,
      default: null,
    },
    durationMinutes: {
      type: Number,
      min: 1,
      max: 10080,
      default: null,
    },
    locationName: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },
    coordinates: {
      lat: { type: Number, min: -90, max: 90, default: null },
      lng: { type: Number, min: -180, max: 180, default: null },
    },
    destinationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Destination',
      default: null,
    },
    attractionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Attraction',
      default: null,
    },
    listingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MarketplaceListing',
      default: null,
    },
    sourceSnapshot: {
      type: sourceSnapshotSchema,
      default: () => ({ sourceType: 'CUSTOM' }),
    },
    customLocation: {
      address: { type: String, trim: true, maxlength: 240, default: '' },
      city: { type: String, trim: true, maxlength: 100, default: '' },
      country: { type: String, trim: true, maxlength: 100, default: '' },
    },
    estimatedCost: {
      type: Number,
      min: 0,
      max: 100000000,
      default: 0,
    },
    currency: {
      type: String,
      enum: SUPPORTED_CURRENCIES,
      default: 'USD',
      uppercase: true,
      trim: true,
      required: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    bookingReference: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },
    status: {
      type: String,
      enum: ACTIVITY_STATUSES,
      default: 'PENDING',
      required: true,
    },
    priority: {
      type: String,
      enum: ACTIVITY_PRIORITIES,
      default: 'MEDIUM',
    },
    coverImageUrl: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    order: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

itineraryActivitySchema.index({ tripId: 1, dayId: 1, order: 1 });
itineraryActivitySchema.index({ tripId: 1, isUnscheduledOutOfRange: 1 });

export const ItineraryActivity = mongoose.model('ItineraryActivity', itineraryActivitySchema);
