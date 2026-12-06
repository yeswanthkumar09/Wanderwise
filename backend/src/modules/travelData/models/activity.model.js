import mongoose from 'mongoose';

export const ACTIVITY_CATEGORIES = Object.freeze([
  'OUTDOOR',
  'CULTURAL',
  'WILDLIFE',
  'WATER',
  'CULINARY',
  'ADVENTURE',
  'WELLNESS',
  'SIGHTSEEING',
]);

const activitySchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      maxlength: 80,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    category: {
      type: String,
      enum: ACTIVITY_CATEGORIES,
      default: 'OUTDOOR',
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

activitySchema.index({ isActive: 1, category: 1, name: 1 });

export const Activity = mongoose.model('Activity', activitySchema);
