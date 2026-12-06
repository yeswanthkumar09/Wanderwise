import mongoose from 'mongoose';
import { SUPPORTED_CURRENCIES } from '../../utils/currency.js';
import { PAYMENT_METHODS } from './expense.model.js';

export const SETTLEMENT_STATUSES = Object.freeze(['RECORDED', 'VOIDED']);

const settlementSchema = new mongoose.Schema(
  {
    tripId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Trip',
      required: true,
      index: true,
    },
    fromUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    toUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    amountMinor: {
      type: Number,
      required: true,
      min: 1,
    },
    currency: {
      type: String,
      enum: SUPPORTED_CURRENCIES,
      required: true,
      uppercase: true,
      trim: true,
      default: 'USD',
    },
    settlementDate: {
      type: Date,
      required: true,
      default: Date.now,
    },
    paymentMethod: {
      type: String,
      enum: PAYMENT_METHODS,
      required: true,
      default: 'BANK_TRANSFER',
    },
    reference: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    status: {
      type: String,
      enum: SETTLEMENT_STATUSES,
      required: true,
      default: 'RECORDED',
    },
    voidedAt: {
      type: Date,
      default: null,
    },
    voidedBy: {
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

settlementSchema.pre('validate', function validateDifferentUsers(next) {
  if (this.fromUserId && this.toUserId && String(this.fromUserId) === String(this.toUserId)) {
    this.invalidate('toUserId', 'Settlement sender and receiver must be different members.');
  }
  next();
});

settlementSchema.index({ tripId: 1, status: 1, settlementDate: -1 });

export const Settlement = mongoose.model('Settlement', settlementSchema);
