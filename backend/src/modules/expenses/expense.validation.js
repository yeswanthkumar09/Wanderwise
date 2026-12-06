import { z } from 'zod';
import { SUPPORTED_CURRENCIES } from '../../utils/currency.js';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_STATUSES,
  PAYMENT_METHODS,
  SPLIT_TYPES,
} from './expense.model.js';
import { SETTLEMENT_STATUSES } from './settlement.model.js';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier format');

const dateInputSchema = z
  .union([z.string().trim().min(1), z.date()])
  .transform((val) => {
    const d = val instanceof Date ? val : new Date(val);
    return Number.isNaN(d.getTime()) ? 'INVALID_DATE' : d;
  })
  .refine((val) => val !== 'INVALID_DATE', { message: 'Invalid date format' });

const optionalDateInputSchema = z
  .union([z.string().trim().min(1), z.date(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined || val === null || val === '') return undefined;
    const d = val instanceof Date ? val : new Date(val);
    return Number.isNaN(d.getTime()) ? 'INVALID_DATE' : d;
  })
  .refine((val) => val !== 'INVALID_DATE', { message: 'Invalid date format' });

const participantInputSchema = z.object({
  userId: objectIdSchema,
  amount: z.coerce.number().min(0).max(100000000).optional(),
  shareMinor: z.coerce.number().int().min(0).max(10000000000).optional(),
  percentage: z.coerce.number().min(0).max(100).optional(),
});

export const tripIdOnlyParamValidation = {
  params: z.object({ tripId: objectIdSchema }),
};

export const tripExpenseParamValidation = {
  params: z.object({ tripId: objectIdSchema, expenseId: objectIdSchema }),
};

export const tripSettlementParamValidation = {
  params: z.object({ tripId: objectIdSchema, settlementId: objectIdSchema }),
};

export const createExpenseValidation = {
  params: z.object({ tripId: objectIdSchema }),
  body: z.object({
    title: z.string().trim().min(1, 'Expense title is required').max(160),
    description: z.string().trim().max(1000).optional().default(''),
    category: z.enum(EXPENSE_CATEGORIES).default('OTHER'),
    amount: z.coerce.number().positive('Expense amount must be greater than zero').max(100000000),
    currency: z.enum(SUPPORTED_CURRENCIES).default('USD'),
    expenseDate: dateInputSchema.optional(),
    paidBy: objectIdSchema,
    paymentMethod: z.enum(PAYMENT_METHODS).default('CARD'),
    splitType: z.enum(SPLIT_TYPES).default('EQUAL'),
    participants: z.array(participantInputSchema).min(1, 'At least one participant is required').max(50),
    notes: z.string().trim().max(1500).optional().default(''),
  }),
};

export const updateExpenseValidation = {
  params: z.object({ tripId: objectIdSchema, expenseId: objectIdSchema }),
  body: z.object({
    title: z.string().trim().min(1).max(160).optional(),
    description: z.string().trim().max(1000).optional(),
    category: z.enum(EXPENSE_CATEGORIES).optional(),
    amount: z.coerce.number().positive('Expense amount must be greater than zero').max(100000000).optional(),
    currency: z.enum(SUPPORTED_CURRENCIES).optional(),
    expenseDate: dateInputSchema.optional(),
    paidBy: objectIdSchema.optional(),
    paymentMethod: z.enum(PAYMENT_METHODS).optional(),
    splitType: z.enum(SPLIT_TYPES).optional(),
    participants: z.array(participantInputSchema).min(1).max(50).optional(),
    notes: z.string().trim().max(1500).optional(),
    expectedVersion: z.coerce.number().int().min(0).optional(),
  }),
};

export const listExpensesQueryValidation = {
  params: z.object({ tripId: objectIdSchema }),
  query: z.object({
    page: z.coerce.number().int().min(1).max(200).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(120).optional(),
    category: z.enum(EXPENSE_CATEGORIES).optional(),
    paidBy: objectIdSchema.optional(),
    participantId: objectIdSchema.optional(),
    status: z.enum(EXPENSE_STATUSES).optional(),
    paymentMethod: z.enum(PAYMENT_METHODS).optional(),
    startDate: optionalDateInputSchema,
    endDate: optionalDateInputSchema,
    minAmount: z.coerce.number().min(0).optional(),
    maxAmount: z.coerce.number().min(0).optional(),
    sort: z.enum(['date_desc', 'date_asc', 'amount_desc', 'amount_asc']).default('date_desc'),
  }),
};

export const upsertBudgetValidation = {
  params: z.object({ tripId: objectIdSchema }),
  body: z.object({
    totalBudget: z.coerce.number().min(0, 'Budget cannot be negative').max(100000000),
    currency: z.enum(SUPPORTED_CURRENCIES),
    categoryAllocations: z
      .array(
        z.object({
          category: z.enum(EXPENSE_CATEGORIES),
          allocated: z.coerce.number().min(0).max(100000000),
        })
      )
      .max(EXPENSE_CATEGORIES.length)
      .optional()
      .default([]),
    notes: z.string().trim().max(1000).optional().default(''),
  }),
};

export const recordSettlementValidation = {
  params: z.object({ tripId: objectIdSchema }),
  body: z
    .object({
      fromUserId: objectIdSchema,
      toUserId: objectIdSchema,
      amount: z.coerce.number().positive('Settlement amount must be greater than zero').max(100000000),
      currency: z.enum(SUPPORTED_CURRENCIES),
      settlementDate: dateInputSchema.optional(),
      paymentMethod: z.enum(PAYMENT_METHODS).default('BANK_TRANSFER'),
      reference: z.string().trim().max(120).optional().default(''),
      notes: z.string().trim().max(1000).optional().default(''),
    })
    .superRefine((data, ctx) => {
      if (data.fromUserId === data.toUserId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['toUserId'],
          message: 'Settlement sender and receiver must be different members.',
        });
      }
    }),
};

export const listSettlementsQueryValidation = {
  params: z.object({ tripId: objectIdSchema }),
  query: z.object({
    status: z.enum(SETTLEMENT_STATUSES).optional(),
  }),
};
