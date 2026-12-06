import mongoose from 'mongoose';
import { SUPPORTED_CURRENCIES } from '../../utils/currency.js';

export { SUPPORTED_CURRENCIES };

export const TRIP_STATUSES = Object.freeze({
  DRAFT: 'DRAFT',
  PLANNING: 'PLANNING',
  READY: 'READY',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  ARCHIVED: 'ARCHIVED',
});

export const TRIP_VISIBILITY = Object.freeze({
  PRIVATE: 'PRIVATE',
  INVITE_ONLY: 'INVITE_ONLY',
});

export const TRIP_MEMBER_ROLES = Object.freeze({
  OWNER: 'OWNER',
  EDITOR: 'EDITOR',
  VIEWER: 'VIEWER',
});

export const TRAVEL_PACES = Object.freeze(['RELAXED', 'BALANCED', 'PACKED']);

const tripMemberSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      enum: Object.values(TRIP_MEMBER_ROLES),
      required: true,
    },
    addedAt: {
      type: Date,
      default: Date.now,
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { _id: false }
);

const destinationSnapshotSchema = new mongoose.Schema(
  {
    destinationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Destination',
      required: true,
    },
    name: { type: String, trim: true, maxlength: 160, required: true },
    slug: { type: String, trim: true, maxlength: 180, default: '' },
    country: { type: String, trim: true, maxlength: 100, default: '' },
    cityLocality: { type: String, trim: true, maxlength: 100, default: '' },
    coverImageUrl: { type: String, trim: true, maxlength: 1000, default: '' },
  },
  { _id: false }
);

const tripSchema = new mongoose.Schema(
  {
    tripCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      maxlength: 24,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 160,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 1200,
      default: '',
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    destinationIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Destination' }],
      default: [],
    },
    destinationSnapshots: {
      type: [destinationSnapshotSchema],
      default: [],
    },
    originLocation: {
      city: { type: String, trim: true, maxlength: 100, default: '' },
      country: { type: String, trim: true, maxlength: 100, default: '' },
      label: { type: String, trim: true, maxlength: 200, default: '' },
    },
    startDate: {
      type: Date,
      default: null,
    },
    endDate: {
      type: Date,
      default: null,
    },
    travelerCount: {
      type: Number,
      required: true,
      min: 1,
      max: 50,
      default: 1,
    },
    visibility: {
      type: String,
      enum: Object.values(TRIP_VISIBILITY),
      default: TRIP_VISIBILITY.PRIVATE,
      required: true,
    },
    status: {
      type: String,
      enum: Object.values(TRIP_STATUSES),
      default: TRIP_STATUSES.PLANNING,
      required: true,
    },
    previousStatus: {
      type: String,
      enum: [...Object.values(TRIP_STATUSES), null],
      default: null,
    },
    budget: {
      estimatedTotal: { type: Number, min: 0, max: 100000000, default: 0 },
      currency: {
        type: String,
        enum: SUPPORTED_CURRENCIES,
        default: 'USD',
        uppercase: true,
        trim: true,
        required: true,
      },
      allocationPreferences: {
        type: [String],
        default: [],
      },
    },
    travelPreferences: {
      styles: { type: [String], default: [] },
      pace: { type: String, enum: TRAVEL_PACES, default: 'BALANCED' },
      accessibilityNotes: { type: String, trim: true, maxlength: 500, default: '' },
    },
    coverImage: {
      url: { type: String, trim: true, maxlength: 1000, default: '' },
      publicId: { type: String, trim: true, maxlength: 255, default: '' },
      altText: { type: String, trim: true, maxlength: 240, default: '' },
    },
    members: {
      type: [tripMemberSchema],
      default: [],
      validate: {
        validator(members) {
          const owners = (members || []).filter((m) => m.role === TRIP_MEMBER_ROLES.OWNER);
          return owners.length === 1;
        },
        message: 'A trip must always have exactly one owner.',
      },
    },
    archivedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

tripSchema.pre('validate', function validateDates(next) {
  if (this.startDate && this.endDate && this.endDate < this.startDate) {
    this.invalidate('endDate', 'End date cannot precede start date.');
  }
  if (this.status !== TRIP_STATUSES.DRAFT && (!this.startDate || !this.endDate)) {
    this.invalidate('startDate', 'Start date and end date are required for non-draft trips.');
  }
  next();
});

tripSchema.index({ ownerId: 1, status: 1, updatedAt: -1 });
tripSchema.index({ 'members.userId': 1, status: 1, updatedAt: -1 });
tripSchema.index({ visibility: 1, status: 1 });
tripSchema.index({ title: 'text', description: 'text', 'originLocation.label': 'text' });

export const Trip = mongoose.model('Trip', tripSchema);
