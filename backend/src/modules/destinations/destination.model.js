import mongoose from 'mongoose';
import { buildDestinationSearchTokens } from './destination.search.js';
import { mediaItemSchema } from './mediaItem.schema.js';

export const DESTINATION_STATUSES = Object.freeze({
  DRAFT: 'DRAFT',
  PENDING_REVIEW: 'PENDING_REVIEW',
  PUBLISHED: 'PUBLISHED',
  REJECTED: 'REJECTED',
  ARCHIVED: 'ARCHIVED',
});

export const DESTINATION_TYPES = Object.freeze([
  'CITY',
  'REGION',
  'ISLAND',
  'MOUNTAIN',
  'COASTAL',
  'CULTURAL_SITE',
  'NATURE_RESERVE',
  'RURAL',
]);

export const DESTINATION_CATEGORIES = Object.freeze([
  'NATURE',
  'CULTURE',
  'HERITAGE',
  'ADVENTURE',
  'CULINARY',
  'WELLNESS',
  'COASTAL',
  'ALPINE',
  'WILDLIFE',
  'URBAN',
]);

export const DESTINATION_BUDGET_LEVELS = Object.freeze(['BUDGET', 'MODERATE', 'LUXURY']);

export const PROVENANCE_CLASSIFICATIONS = Object.freeze([
  'VERIFIED',
  'ADMIN_ENTERED',
  'EXTERNALLY_SOURCED',
  'ESTIMATED',
  'TEST_FIXTURE',
]);

export const PERMITTED_STATUS_TRANSITIONS = Object.freeze({
  [DESTINATION_STATUSES.DRAFT]: [
    DESTINATION_STATUSES.PENDING_REVIEW,
    DESTINATION_STATUSES.PUBLISHED,
    DESTINATION_STATUSES.ARCHIVED,
  ],
  [DESTINATION_STATUSES.PENDING_REVIEW]: [
    DESTINATION_STATUSES.PUBLISHED,
    DESTINATION_STATUSES.REJECTED,
    DESTINATION_STATUSES.ARCHIVED,
  ],
  [DESTINATION_STATUSES.PUBLISHED]: [DESTINATION_STATUSES.ARCHIVED],
  [DESTINATION_STATUSES.REJECTED]: [
    DESTINATION_STATUSES.DRAFT,
    DESTINATION_STATUSES.PENDING_REVIEW,
    DESTINATION_STATUSES.PUBLISHED,
    DESTINATION_STATUSES.ARCHIVED,
  ],
  [DESTINATION_STATUSES.ARCHIVED]: [DESTINATION_STATUSES.DRAFT],
});

const attractionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 140 },
    summary: { type: String, trim: true, maxlength: 500, default: '' },
    category: { type: String, trim: true, maxlength: 60, default: '' },
  },
  { _id: false }
);

const destinationSchema = new mongoose.Schema(
  {
    // Basic Information
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 140,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      maxlength: 160,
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
    country: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    countryCode: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: 3,
      default: '',
    },
    stateProvince: {
      type: String,
      trim: true,
      maxlength: 100,
      default: '',
    },
    cityLocality: {
      type: String,
      trim: true,
      maxlength: 100,
      default: '',
    },
    destinationType: {
      type: String,
      enum: DESTINATION_TYPES,
      required: true,
    },
    categories: {
      type: [String],
      default: [],
    },
    activityTags: {
      type: [String],
      default: [],
    },
    budgetLevel: {
      type: String,
      enum: ['', ...DESTINATION_BUDGET_LEVELS],
      default: '',
    },
    languages: {
      type: [String],
      default: [],
    },
    bestTimeToVisit: {
      type: [String],
      default: [],
    },
    timeZone: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },

    // Geographic Information (Coordinates never fabricated)
    latitude: {
      type: Number,
      min: -90,
      max: 90,
      default: null,
    },
    longitude: {
      type: Number,
      min: -180,
      max: 180,
      default: null,
    },
    regionDescription: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    location: {
      type: {
        type: String,
        enum: ['Point'],
      },
      coordinates: {
        type: [Number],
      },
    },

    // Travel Information (Indicative / optional; never fabricated)
    indicativeBudget: {
      minPerDay: { type: Number, min: 0, default: null },
      maxPerDay: { type: Number, min: 0, default: null },
      currency: { type: String, trim: true, uppercase: true, maxlength: 3, default: 'USD' },
      isEstimate: { type: Boolean, default: true },
      basisNote: { type: String, trim: true, maxlength: 240, default: '' },
    },
    typicalDurationDays: {
      min: { type: Number, min: 1, max: 90, default: null },
      max: { type: Number, min: 1, max: 90, default: null },
    },
    knownAttractions: {
      type: [attractionSchema],
      default: [],
    },
    travelTips: {
      type: [String],
      default: [],
    },
    accessibilityInfo: {
      summary: { type: String, trim: true, maxlength: 600, default: '' },
      mobilityNotes: { type: String, trim: true, maxlength: 400, default: '' },
    },
    climateInfo: {
      summary: { type: String, trim: true, maxlength: 600, default: '' },
      seasonalNotes: { type: String, trim: true, maxlength: 400, default: '' },
      verified: { type: Boolean, default: false },
    },

    // Normalized prefix/word tokens for indexed discovery search
    searchTokens: {
      type: [String],
      default: [],
      select: false,
    },

    // Media (Cloudinary or documented adapter publicIds)
    coverImage: {
      type: mediaItemSchema,
      default: null,
    },
    gallery: {
      type: [mediaItemSchema],
      default: [],
    },

    // Management & Data Provenance
    status: {
      type: String,
      enum: Object.values(DESTINATION_STATUSES),
      default: DESTINATION_STATUSES.DRAFT,
      required: true,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    featured: {
      type: Boolean,
      default: false,
    },
    provenance: {
      classification: {
        type: String,
        enum: PROVENANCE_CLASSIFICATIONS,
        default: 'ADMIN_ENTERED',
        required: true,
      },
      sourceName: {
        type: String,
        trim: true,
        maxlength: 140,
        default: 'Wanderwise Editorial Desk',
      },
      sourceUrl: {
        type: String,
        trim: true,
        maxlength: 500,
        default: '',
      },
      notes: {
        type: String,
        trim: true,
        maxlength: 500,
        default: '',
      },
      lastReviewedAt: {
        type: Date,
        default: null,
      },
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    publishedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    publishedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// Keep GeoJSON Point & searchTokens synchronized strictly with destination fields
destinationSchema.pre('validate', function syncDerivedFields(next) {
  const hasLat = typeof this.latitude === 'number' && !Number.isNaN(this.latitude);
  const hasLng = typeof this.longitude === 'number' && !Number.isNaN(this.longitude);

  if (hasLat && hasLng) {
    this.location = {
      type: 'Point',
      coordinates: [this.longitude, this.latitude],
    };
  } else {
    this.location = undefined;
  }

  this.searchTokens = buildDestinationSearchTokens(this);
  next();
});

const SEARCHABLE_FIELDS = new Set([
  'name',
  'cityLocality',
  'stateProvince',
  'country',
  'categories',
  'knownAttractions',
  'shortDescription',
]);

const UPDATE_OPERATORS = [
  '$set',
  '$setOnInsert',
  '$unset',
  '$push',
  '$addToSet',
  '$pull',
  '$pullAll',
];

function extractModifiedKeys(update) {
  if (!update || typeof update !== 'object') return [];
  const keys = new Set();
  for (const [k, v] of Object.entries(update)) {
    if (UPDATE_OPERATORS.includes(k) && v && typeof v === 'object') {
      for (const innerKey of Object.keys(v)) {
        keys.add(innerKey.split('.')[0]);
      }
    } else if (!k.startsWith('$')) {
      keys.add(k.split('.')[0]);
    }
  }
  return Array.from(keys);
}

// Enforce server-side token generation: block query-level & replacement writes touching
// searchable fields or searchTokens directly, except controlled internal seed/backfill ops.
destinationSchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace'],
  function guardSearchTokens(next) {
    const options = this.getOptions?.() || {};
    const controlledMode = options.__allowControlledSearchTokenWrite;
    const update = this.getUpdate?.() || {};
    const modifiedKeys = extractModifiedKeys(update);

    if (controlledMode === 'BACKFILL') {
      const onlySearchTokens =
        modifiedKeys.includes('searchTokens') &&
        modifiedKeys.every(
          (k) => k === 'searchTokens' || k === 'updatedAt' || k === 'createdAt'
        );
      if (!onlySearchTokens) {
        return next(
          new Error('Controlled BACKFILL writes may only update searchTokens.')
        );
      }
      return next();
    }

    if (controlledMode === 'SEED_UPSERT') {
      const hasTokens = modifiedKeys.includes('searchTokens');
      if (!hasTokens) {
        return next(
          new Error('Controlled SEED_UPSERT must supply generated searchTokens.')
        );
      }
      return next();
    }

    const touchesSearchable = modifiedKeys.some((k) => SEARCHABLE_FIELDS.has(k));
    const touchesTokens = modifiedKeys.includes('searchTokens');
    if (touchesSearchable || touchesTokens) {
      return next(
        new Error(
          'Direct query/replacement updates to searchable fields or searchTokens are forbidden. Use document.save() via destination.service.js so searchTokens are generated server-side.'
        )
      );
    }

    return next();
  }
);

// Focused, purposeful indexes
destinationSchema.index({ status: 1, searchTokens: 1 });
destinationSchema.index({ status: 1, featured: -1, publishedAt: -1 });
destinationSchema.index({ status: 1, country: 1, stateProvince: 1 });
destinationSchema.index({ status: 1, categories: 1, destinationType: 1 });
destinationSchema.index({ location: '2dsphere' }, { sparse: true });
destinationSchema.index({
  name: 'text',
  cityLocality: 'text',
  stateProvince: 'text',
  country: 'text',
  categories: 'text',
  shortDescription: 'text',
});

export const Destination = mongoose.model('Destination', destinationSchema);

const rawBulkWrite = Destination.bulkWrite.bind(Destination);
Destination.bulkWrite = async function guardedBulkWrite(ops = [], options = {}) {
  if (options?.__allowControlledSearchTokenWrite !== 'BACKFILL') {
    for (const op of ops) {
      const doc = op?.insertOne?.document || op?.replaceOne?.replacement;
      if (doc) {
        const keys = extractModifiedKeys(doc);
        if (keys.some((k) => SEARCHABLE_FIELDS.has(k) || k === 'searchTokens')) {
          throw new Error(
            'Application Destination.bulkWrite modifying searchable fields or searchTokens is forbidden outside controlled backfill.'
          );
        }
      }
      const upd = op?.updateOne?.update || op?.updateMany?.update;
      if (upd) {
        const keys = extractModifiedKeys(upd);
        if (keys.some((k) => SEARCHABLE_FIELDS.has(k) || k === 'searchTokens')) {
          throw new Error(
            'Application Destination.bulkWrite updating searchable fields or searchTokens is forbidden outside controlled backfill.'
          );
        }
      }
    }
  }
  return rawBulkWrite(ops, options);
};
