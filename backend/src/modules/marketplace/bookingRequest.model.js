import mongoose from 'mongoose';

export const BOOKING_REQUEST_STATUSES = Object.freeze({
  PENDING: 'PENDING',
  ACCEPTED: 'ACCEPTED',
  REJECTED: 'REJECTED',
  CANCELLED: 'CANCELLED',
});

const bookingRequestSchema = new mongoose.Schema(
  {
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    listingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MarketplaceListing',
      required: true,
      index: true,
    },
    requestedDate: {
      type: Date,
      required: true,
    },
    requestedEndDate: {
      type: Date,
      default: null,
    },
    packageType: {
      type: String,
      enum: ['', 'FIXED_DEPARTURE', 'FLEXIBLE'],
      default: '',
    },
    departureScheduleId: {
      type: String,
      trim: true,
      maxlength: 100,
      default: '',
    },
    departureLabel: {
      type: String,
      trim: true,
      maxlength: 160,
      default: '',
    },
    requestedGroupSize: {
      type: Number,
      required: true,
      min: 1,
      max: 100,
    },
    customerMessage: {
      type: String,
      trim: true,
      maxlength: 1500,
      default: '',
    },
    priceSnapshot: {
      amount: { type: Number, min: 0, default: null },
      unit: { type: String, default: '' },
      pricingType: { type: String, enum: ['ESTIMATED', 'FIXED'], default: 'ESTIMATED' },
    },
    currency: {
      type: String,
      trim: true,
      uppercase: true,
      length: 3,
      default: 'USD',
    },
    status: {
      type: String,
      enum: Object.values(BOOKING_REQUEST_STATUSES),
      default: BOOKING_REQUEST_STATUSES.PENDING,
      required: true,
    },
    sellerResponse: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    respondedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

bookingRequestSchema.index({ customerId: 1, status: 1, createdAt: -1 });
bookingRequestSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
bookingRequestSchema.index({ customerId: 1, listingId: 1, requestedDate: 1, status: 1 });

export const BookingRequest = mongoose.model('BookingRequest', bookingRequestSchema);
