import mongoose from 'mongoose';

export const FEEDBACK_ACTIONS = Object.freeze([
  'RELEVANT',
  'NOT_RELEVANT',
  'SAVED',
  'DISMISSED',
  'VISITED',
]);

export const FEEDBACK_SOURCES = Object.freeze(['DISCOVERY', 'SIMILAR', 'TRIP']);

const recommendationFeedbackSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    destinationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Destination',
      required: true,
      index: true,
    },
    tripId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Trip',
      default: null,
    },
    action: {
      type: String,
      enum: FEEDBACK_ACTIONS,
      required: true,
    },
    source: {
      type: String,
      enum: FEEDBACK_SOURCES,
      default: 'DISCOVERY',
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: true },
    versionKey: false,
  }
);

recommendationFeedbackSchema.index({ userId: 1, destinationId: 1, action: 1 }, { unique: true });

export const RecommendationFeedback = mongoose.model(
  'RecommendationFeedback',
  recommendationFeedbackSchema
);
