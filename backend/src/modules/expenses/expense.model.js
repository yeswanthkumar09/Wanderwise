import mongoose from 'mongoose';
import { SUPPORTED_CURRENCIES } from '../../utils/currency.js';

export const EXPENSE_CATEGORIES = Object.freeze([
  'ACCOMMODATION',
  'TRANSPORTATION',
  'FOOD',
  'ACTIVITIES',
  'SHOPPING',
  'TICKETS',
  'FUEL',
  'PARKING',
  'MEDICAL',
  'COMMUNICATION',
  'INSURANCE',
  'OTHER',
]);

export const PAYMENT_METHODS = Object.freeze([
  'CASH',
  'CARD',
  'UPI',
  'BANK_TRANSFER',
  'OTHER',
]);

export const SPLIT_TYPES = Object.freeze(['EQUAL', 'EXACT', 'PERCENTAGE']);

export const EXPENSE_STATUSES = Object.freeze(['ACTIVE', 'VOIDED']);

const participantSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    shareMinor: {
      type: Number,
      required: true,
      min: 0,
    },
    percentageBps: {
      type: Number,
      default: null,
      min: 0,
      max: 10000,
    },
  },
  { _id: false }
);

const receiptSchema = new mongoose.Schema(
  {
    mediaAssetId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MediaAsset',
      default: null,
    },
    publicId: { type: String, trim: true, maxlength: 255, default: '' },
    originalFilename: { type: String, trim: true, maxlength: 255, default: '' },
    mimeType: { type: String, trim: true, maxlength: 100, default: '' },
    bytes: { type: Number, min: 0, default: 0 },
  },
  { _id: false }
);

const expenseSchema = new mongoose.Schema(
  {
    tripId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Trip',
      required: true,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    paidBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 160,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    category: {
      type: String,
      enum: EXPENSE_CATEGORIES,
      required: true,
      default: 'OTHER',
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
    expenseDate: {
      type: Date,
      required: true,
      default: Date.now,
    },
    paymentMethod: {
      type: String,
      enum: PAYMENT_METHODS,
      required: true,
      default: 'CARD',
    },
    splitType: {
      type: String,
      enum: SPLIT_TYPES,
      required: true,
      default: 'EQUAL',
    },
    participants: {
      type: [participantSchema],
      required: true,
      validate: {
        validator(items) {
          return Array.isArray(items) && items.length > 0;
        },
        message: 'At least one participant is required for an expense.',
      },
    },
    receipt: {
      type: receiptSchema,
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1500,
      default: '',
    },
    status: {
      type: String,
      enum: EXPENSE_STATUSES,
      required: true,
      default: 'ACTIVE',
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
    optimisticConcurrency: true,
  }
);

expenseSchema.index({ tripId: 1, expenseDate: -1 });
expenseSchema.index({ tripId: 1, category: 1 });
expenseSchema.index({ tripId: 1, status: 1 });
expenseSchema.index({ tripId: 1, 'participants.userId': 1 });
expenseSchema.index({ tripId: 1, paidBy: 1 });

export const Expense = mongoose.model('Expense', expenseSchema);
