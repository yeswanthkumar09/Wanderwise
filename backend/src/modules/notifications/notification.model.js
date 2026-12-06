import mongoose from 'mongoose';

export const NOTIFICATION_TYPES = Object.freeze({
  SELLER_VERIFICATION_APPROVED: 'SELLER_VERIFICATION_APPROVED',
  SELLER_VERIFICATION_REJECTED: 'SELLER_VERIFICATION_REJECTED',
  LISTING_APPROVED: 'LISTING_APPROVED',
  LISTING_REJECTED: 'LISTING_REJECTED',
  LISTING_SUSPENDED: 'LISTING_SUSPENDED',
  NEW_INQUIRY: 'NEW_INQUIRY',
  INQUIRY_RESPONDED: 'INQUIRY_RESPONDED',
  NEW_BOOKING_REQUEST: 'NEW_BOOKING_REQUEST',
  BOOKING_REQUEST_ACCEPTED: 'BOOKING_REQUEST_ACCEPTED',
  BOOKING_REQUEST_REJECTED: 'BOOKING_REQUEST_REJECTED',
  BOOKING_REQUEST_CANCELLED: 'BOOKING_REQUEST_CANCELLED',
  TRIP_INVITATION_RECEIVED: 'TRIP_INVITATION_RECEIVED',
  TRIP_INVITATION_ACCEPTED: 'TRIP_INVITATION_ACCEPTED',
  TRIP_INVITATION_REJECTED: 'TRIP_INVITATION_REJECTED',
  TRIP_MEMBER_REMOVED: 'TRIP_MEMBER_REMOVED',
  TRIP_DETAILS_UPDATED: 'TRIP_DETAILS_UPDATED',
  TRIP_ITINERARY_UPDATED: 'TRIP_ITINERARY_UPDATED',
  TRIP_COMMENT_ADDED: 'TRIP_COMMENT_ADDED',
  EXPENSE_ADDED: 'EXPENSE_ADDED',
  EXPENSE_UPDATED: 'EXPENSE_UPDATED',
  EXPENSE_VOIDED: 'EXPENSE_VOIDED',
  SETTLEMENT_RECORDED: 'SETTLEMENT_RECORDED',
  SETTLEMENT_VOIDED: 'SETTLEMENT_VOIDED',
  BUDGET_UPDATED: 'BUDGET_UPDATED',
  BUDGET_THRESHOLD_CROSSED: 'BUDGET_THRESHOLD_CROSSED',
});

const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: Object.values(NOTIFICATION_TYPES),
      required: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    message: { type: String, required: true, trim: true, maxlength: 600 },
    entityType: { type: String, trim: true, maxlength: 60, default: '' },
    entityId: { type: String, trim: true, maxlength: 120, default: '' },
    linkRoute: { type: String, trim: true, maxlength: 240, default: '' },
    dedupeKey: {
      type: String,
      trim: true,
      maxlength: 200,
    },
    emailSent: { type: Boolean, default: false },
    readAt: { type: Date, default: null },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

// Unique sparse index prevents duplicate notifications and emails on retries
notificationSchema.index({ dedupeKey: 1 }, { unique: true, sparse: true });
notificationSchema.index({ userId: 1, readAt: 1, createdAt: -1 });

export const Notification = mongoose.model('Notification', notificationSchema);
