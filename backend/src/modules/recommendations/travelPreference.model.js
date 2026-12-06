import mongoose from 'mongoose';
import { DESTINATION_CATEGORIES } from '../destinations/destination.model.js';
import { SUPPORTED_CURRENCIES } from '../../utils/currency.js';

export const TRAVEL_STYLES = Object.freeze([
  'ADVENTURE',
  'RELAXATION',
  'CULTURAL',
  'HISTORICAL',
  'NATURE',
  'SPIRITUAL',
  'FOOD',
  'BEACH',
  'WILDLIFE',
  'URBAN_EXPLORATION',
]);

export const GROUP_PREFERENCES = Object.freeze(['SOLO', 'COUPLE', 'FAMILY', 'GROUP', 'ANY']);

export const TRAVEL_MODES = Object.freeze(['DRIVING', 'WALKING', 'CYCLING']);

const travelPreferenceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    preferredCategories: {
      type: [{ type: String, enum: DESTINATION_CATEGORIES }],
      default: [],
    },
    preferredTravelStyles: {
      type: [{ type: String, enum: TRAVEL_STYLES }],
      default: [],
    },
    preferredClimate: {
      type: String,
      trim: true,
      maxlength: 60,
      default: '',
    },
    preferredBudget: {
      minPerDay: { type: Number, min: 0, max: 1000000, default: null },
      maxPerDay: { type: Number, min: 0, max: 1000000, default: null },
      currency: { type: String, enum: SUPPORTED_CURRENCIES, default: 'USD' },
    },
    preferredDurationDays: {
      min: { type: Number, min: 1, max: 90, default: null },
      max: { type: Number, min: 1, max: 90, default: null },
    },
    preferredTravelModes: {
      type: [{ type: String, enum: TRAVEL_MODES }],
      default: [],
    },
    preferredRegions: {
      type: [{ type: String, trim: true, maxlength: 80 }],
      default: [],
    },
    groupPreference: {
      type: String,
      enum: GROUP_PREFERENCES,
      default: 'ANY',
    },
    accessibilityNotes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    preferredLanguages: {
      type: [{ type: String, trim: true, maxlength: 50 }],
      default: [],
    },
    excludedCategories: {
      type: [{ type: String, enum: DESTINATION_CATEGORIES }],
      default: [],
    },
    excludedCountries: {
      type: [{ type: String, trim: true, maxlength: 80 }],
      default: [],
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export const TravelPreference = mongoose.model('TravelPreference', travelPreferenceSchema);
