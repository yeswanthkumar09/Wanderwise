import mongoose from 'mongoose';

export const INQUIRY_STATUSES = Object.freeze({
  OPEN: 'OPEN',
  RESPONDED: 'RESPONDED',
  CLOSED: 'CLOSED',
});

const inquirySchema = new mongoose.Schema(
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
    subject: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 160,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 2000,
    },
    status: {
      type: String,
      enum: Object.values(INQUIRY_STATUSES),
      default: INQUIRY_STATUSES.OPEN,
      required: true,
    },
    sellerResponse: {
      type: String,
      trim: true,
      maxlength: 2500,
      default: '',
    },
    respondedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
    closedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

inquirySchema.index({ customerId: 1, status: 1, createdAt: -1 });
inquirySchema.index({ sellerId: 1, status: 1, createdAt: -1 });

export const Inquiry = mongoose.model('Inquiry', inquirySchema);
