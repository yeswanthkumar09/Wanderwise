import { z } from 'zod';
import { mediaInputSchema } from '../../services/media.validation.js';
import {
  DESTINATION_CATEGORIES,
  DESTINATION_STATUSES,
  DESTINATION_TYPES,
  PROVENANCE_CLASSIFICATIONS,
} from './destination.model.js';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier format');

const attractionInputSchema = z
  .object({
    name: z.string().trim().min(2).max(140),
    summary: z.string().trim().max(500).optional().default(''),
    category: z.string().trim().max(60).optional().default(''),
  })
  .strict();

const destinationBodyBase = {
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(140),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase kebab-case')
    .max(160)
    .optional(),
  shortDescription: z
    .string()
    .trim()
    .min(10, 'Short description must be at least 10 characters')
    .max(320),
  detailedDescription: z
    .string()
    .trim()
    .min(20, 'Detailed description must be at least 20 characters')
    .max(6000),
  country: z.string().trim().min(2).max(100),
  stateProvince: z.string().trim().max(100).optional().default(''),
  cityLocality: z.string().trim().max(100).optional().default(''),
  destinationType: z.enum(DESTINATION_TYPES),
  categories: z.array(z.enum(DESTINATION_CATEGORIES)).max(8).optional().default([]),
  languages: z.array(z.string().trim().min(1).max(60)).max(15).optional().default([]),
  bestTimeToVisit: z.array(z.string().trim().min(2).max(40)).max(12).optional().default([]),
  timeZone: z.string().trim().max(80).optional().default(''),

  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  regionDescription: z.string().trim().max(300).optional().default(''),

  indicativeBudget: z
    .object({
      minPerDay: z.number().min(0).max(50000).nullable().optional(),
      maxPerDay: z.number().min(0).max(50000).nullable().optional(),
      currency: z.string().trim().toUpperCase().length(3).optional().default('USD'),
      basisNote: z.string().trim().max(240).optional().default(''),
    })
    .strict()
    .optional(),
  typicalDurationDays: z
    .object({
      min: z.number().int().min(1).max(90).nullable().optional(),
      max: z.number().int().min(1).max(90).nullable().optional(),
    })
    .strict()
    .optional(),
  knownAttractions: z.array(attractionInputSchema).max(20).optional().default([]),
  travelTips: z.array(z.string().trim().min(3).max(300)).max(20).optional().default([]),
  accessibilityInfo: z
    .object({
      summary: z.string().trim().max(600).optional().default(''),
      mobilityNotes: z.string().trim().max(400).optional().default(''),
    })
    .strict()
    .optional(),
  climateInfo: z
    .object({
      summary: z.string().trim().max(600).optional().default(''),
      seasonalNotes: z.string().trim().max(400).optional().default(''),
      verified: z.boolean().optional().default(false),
    })
    .strict()
    .optional(),

  coverImage: mediaInputSchema.nullable().optional(),
  gallery: z.array(mediaInputSchema).max(12).optional().default([]),

  featured: z.boolean().optional().default(false),
  status: z
    .enum([DESTINATION_STATUSES.DRAFT, DESTINATION_STATUSES.PENDING_REVIEW])
    .optional(),
  provenance: z
    .object({
      classification: z.enum(PROVENANCE_CLASSIFICATIONS).default('ADMIN_ENTERED'),
      sourceName: z.string().trim().min(2).max(140).default('Wanderwise Editorial Desk'),
      sourceUrl: z.string().trim().max(500).optional().default(''),
      notes: z.string().trim().max(500).optional().default(''),
    })
    .strict()
    .optional(),
};

function refineCoordinatesAndRanges(data, ctx) {
  const hasLat = typeof data.latitude === 'number';
  const hasLng = typeof data.longitude === 'number';
  if (hasLat !== hasLng) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['latitude'],
      message: 'Both latitude and longitude must be provided together',
    });
  }

  if (
    data.indicativeBudget &&
    typeof data.indicativeBudget.minPerDay === 'number' &&
    typeof data.indicativeBudget.maxPerDay === 'number' &&
    data.indicativeBudget.minPerDay > data.indicativeBudget.maxPerDay
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['indicativeBudget', 'maxPerDay'],
      message: 'Maximum daily budget must be greater than or equal to minimum',
    });
  }

  if (
    data.typicalDurationDays &&
    typeof data.typicalDurationDays.min === 'number' &&
    typeof data.typicalDurationDays.max === 'number' &&
    data.typicalDurationDays.min > data.typicalDurationDays.max
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['typicalDurationDays', 'max'],
      message: 'Maximum duration days must be greater than or equal to minimum',
    });
  }
}

export const createDestinationValidation = {
  body: z.object(destinationBodyBase).strict().superRefine(refineCoordinatesAndRanges),
};

export const updateDestinationValidation = {
  params: z.object({ id: objectIdSchema }).strict(),
  body: z
    .object({
      ...destinationBodyBase,
      name: destinationBodyBase.name.optional(),
      shortDescription: destinationBodyBase.shortDescription.optional(),
      detailedDescription: destinationBodyBase.detailedDescription.optional(),
      country: destinationBodyBase.country.optional(),
      destinationType: destinationBodyBase.destinationType.optional(),
      categories: z.array(z.enum(DESTINATION_CATEGORIES)).max(8).optional(),
      languages: z.array(z.string().trim().min(1).max(60)).max(15).optional(),
      bestTimeToVisit: z.array(z.string().trim().min(2).max(40)).max(12).optional(),
      knownAttractions: z.array(attractionInputSchema).max(20).optional(),
      travelTips: z.array(z.string().trim().min(3).max(300)).max(20).optional(),
      gallery: z.array(mediaInputSchema).max(12).optional(),
      featured: z.boolean().optional(),
      status: z
        .enum([DESTINATION_STATUSES.DRAFT, DESTINATION_STATUSES.PENDING_REVIEW])
        .optional(),
    })
    .strict()
    .superRefine(refineCoordinatesAndRanges),
};

export const destinationIdParamValidation = {
  params: z.object({ id: objectIdSchema }).strict(),
};

export const rejectDestinationValidation = {
  params: z.object({ id: objectIdSchema }).strict(),
  body: z
    .object({
      reason: z
        .string({ required_error: 'Rejection reason is required' })
        .trim()
        .min(5, 'Rejection reason must be at least 5 characters')
        .max(500),
    })
    .strict(),
};

export const publicDiscoverQueryValidation = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).max(500).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(12),
      q: z.string().trim().max(120).optional().default(''),
      country: z.string().trim().max(100).optional().default(''),
      state: z.string().trim().max(100).optional().default(''),
      type: z.enum(DESTINATION_TYPES).optional(),
      category: z.enum(DESTINATION_CATEGORIES).optional(),
      maxBudget: z.coerce.number().min(0).max(50000).optional(),
      minBudget: z.coerce.number().min(0).max(50000).optional(),
      bestTime: z.string().trim().max(40).optional().default(''),
      sort: z
        .enum(['featured', 'newest', 'name_asc', 'budget_asc', 'relevance'])
        .default('featured'),
      nearLat: z.coerce.number().min(-90).max(90).optional(),
      nearLng: z.coerce.number().min(-180).max(180).optional(),
      radiusKm: z.coerce.number().min(1).max(5000).default(250),
    })
    .strict()
    .superRefine((data, ctx) => {
      const hasLat = typeof data.nearLat === 'number';
      const hasLng = typeof data.nearLng === 'number';
      if (hasLat !== hasLng) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [hasLat ? 'nearLng' : 'nearLat'],
          message: 'Both nearLat and nearLng must be provided together',
        });
      }
    }),
};

export const publicSlugParamValidation = {
  params: z
    .object({
      slug: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Invalid destination slug'),
    })
    .strict(),
};

export const savedDestinationParamValidation = {
  params: z
    .object({
      destinationId: objectIdSchema,
    })
    .strict(),
};

export const savedListQueryValidation = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).max(500).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(20),
    })
    .strict(),
};
