import mongoose from 'mongoose';
import { SUPPORTED_CURRENCIES } from '../../utils/currency.js';
import { EXPENSE_CATEGORIES } from './expense.model.js';

const categoryAllocationSchema = new mongoose.Schema(
  {
    category: {
      type: String,
      enum: EXPENSE_CATEGORIES,
      required: true,
    },
    allocatedMinor: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false }
);

const tripBudgetSchema = new mongoose.Schema(
  {
    tripId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Trip',
      required: true,
      unique: true,
    },
    totalBudgetMinor: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    currency: {
      type: String,
      enum: SUPPORTED_CURRENCIES,
      required: true,
      uppercase: true,
      trim: true,
      default: 'USD',
    },
    categoryAllocations: {
      type: [categoryAllocationSchema],
      default: [],
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export const TripBudget = mongoose.model('TripBudget', tripBudgetSchema);
