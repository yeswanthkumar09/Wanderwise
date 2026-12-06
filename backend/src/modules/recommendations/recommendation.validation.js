import { z } from 'zod';
import { DESTINATION_CATEGORIES } from '../destinations/destination.model.js';
import { SUPPORTED_CURRENCIES } from '../../utils/currency.js';
import { FEEDBACK_ACTIONS, FEEDBACK_SOURCES } from './recommendationFeedback.model.js';
import { GROUP_PREFERENCES, TRAVEL_MODES, TRAVEL_STYLES } from './travelPreference.model.js';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier format');

export const destinationRecommendationsQueryValidation = {
  query: z.object({
    limit: z.coerce.number().int().min(1).max(30).default(9),
    page: z.coerce.number().int().min(1).max(50).default(1),
    maxBudget: z.coerce.number().min(0).max(1000000).optional(),
    currency: z.enum(SUPPORTED_CURRENCIES).optional(),
    category: z.enum(DESTINATION_CATEGORIES).optional(),
    style: z.enum(TRAVEL_STYLES).optional(),
    activityTag: z.string().trim().min(1).max(80).optional(),
    budgetLevel: z.enum(['BUDGET', 'MODERATE', 'LUXURY']).optional(),
  }),
};

export const similarDestinationsValidation = {
  params: z.object({ destinationId: objectIdSchema }),
  query: z.object({
    limit: z.coerce.number().int().min(1).max(20).default(6),
  }),
};

export const tripRecommendationsValidation = {
  params: z.object({ tripId: objectIdSchema }),
  query: z.object({
    limit: z.coerce.number().int().min(1).max(20).default(6),
  }),
};

export const recommendationFeedbackValidation = {
  body: z.object({
    destinationId: objectIdSchema,
    tripId: objectIdSchema.nullable().optional(),
    action: z.enum(FEEDBACK_ACTIONS),
    source: z.enum(FEEDBACK_SOURCES).default('DISCOVERY'),
  }),
};

export const upsertTravelPreferencesValidation = {
  body: z.object({
    preferredCategories: z.array(z.enum(DESTINATION_CATEGORIES)).max(10).optional().default([]),
    preferredTravelStyles: z.array(z.enum(TRAVEL_STYLES)).max(10).optional().default([]),
    preferredClimate: z.string().trim().max(60).optional().default(''),
    preferredBudget: z
      .object({
        minPerDay: z.coerce.number().min(0).max(1000000).nullable().optional(),
        maxPerDay: z.coerce.number().min(0).max(1000000).nullable().optional(),
        currency: z.enum(SUPPORTED_CURRENCIES).optional().default('USD'),
      })
      .optional(),
    preferredDurationDays: z
      .object({
        min: z.coerce.number().int().min(1).max(90).nullable().optional(),
        max: z.coerce.number().int().min(1).max(90).nullable().optional(),
      })
      .optional(),
    preferredTravelModes: z.array(z.enum(TRAVEL_MODES)).max(3).optional().default([]),
    preferredRegions: z.array(z.string().trim().min(1).max(80)).max(15).optional().default([]),
    groupPreference: z.enum(GROUP_PREFERENCES).optional().default('ANY'),
    accessibilityNotes: z.string().trim().max(500).optional().default(''),
    preferredLanguages: z.array(z.string().trim().min(1).max(50)).max(15).optional().default([]),
    excludedCategories: z.array(z.enum(DESTINATION_CATEGORIES)).max(10).optional().default([]),
    excludedCountries: z.array(z.string().trim().min(1).max(80)).max(20).optional().default([]),
  }),
};
