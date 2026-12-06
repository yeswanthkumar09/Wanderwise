import mongoose from 'mongoose';

const savedDestinationSchema = new mongoose.Schema(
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
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

// Prevents duplicate saved records per user and accelerates saved-status checks
savedDestinationSchema.index({ userId: 1, destinationId: 1 }, { unique: true });

export const SavedDestination = mongoose.model(
  'SavedDestination',
  savedDestinationSchema
);
