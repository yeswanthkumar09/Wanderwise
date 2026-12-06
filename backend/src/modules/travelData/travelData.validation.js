import { z } from 'zod';
import { mediaInputSchema } from '../../services/media.validation.js';
import { ACTIVITY_CATEGORIES } from './models/activity.model.js';
import { ATTRACTION_CATEGORIES } from './models/attraction.model.js';
import { BUDGET_LEVELS, TRAVELER_TYPES } from './models/destinationBudget.model.js';
import { GUIDE_CATEGORIES } from './models/travelGuide.model.js';
import {
  KNOWLEDGE_PUBLICATION_STATUSES,
  KNOWLEDGE_SOURCE_TYPES,
  KNOWLEDGE_VERIFICATION_STATUSES,
} from './models/provenance.schema.js';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier format');

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase kebab-case')
  .max(200);

const sourceMetadataInputSchema = z
  .object({
    sourceType: z.enum(KNOWLEDGE_SOURCE_TYPES).optional(),
    sourceName: z.string().trim().max(200).optional(),
    sourceUrl: z.string().trim().max(500).optional(),
    sourceDescription: z.string().trim().max(600).optional(),
    verificationStatus: z.enum(KNOWLEDGE_VERIFICATION_STATUSES).optional(),
    verificationNotes: z.string().trim().max(1000).optional(),
  })
  .strict();

export const idParamValidation = {
  params: z.object({ id: objectIdSchema }),
};

export const slugParamValidation = {
  params: z.object({ slug: slugSchema }),
};

export const publicDestinationsQueryValidation = {
  query: z.object({
    q: z.string().trim().max(120).optional(),
    country: z.string().trim().max(100).optional(),
    state: z.string().trim().max(100).optional(),
    category: z.string().trim().max(60).optional(),
    activity: z.string().trim().max(80).optional(),
    budgetLevel: z.enum(BUDGET_LEVELS).optional(),
    season: z.string().trim().max(40).optional(),
    sort: z.enum(['featured', 'name_asc', 'name_desc', 'newest']).optional().default('featured'),
    page: z.coerce.number().int().min(1).max(200).optional().default(1),
    limit: z.coerce.number().int().min(1).max(50).optional().default(12),
  }),
};

export const publicAttractionsQueryValidation = {
  query: z.object({
    destinationId: objectIdSchema.optional(),
    category: z.enum(ATTRACTION_CATEGORIES).optional(),
    activity: z.string().trim().max(80).optional(),
    page: z.coerce.number().int().min(1).max(200).optional().default(1),
    limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  }),
};

export const adminListQueryValidation = {
  query: z.object({
    destinationId: objectIdSchema.optional(),
    publicationStatus: z.enum(Object.values(KNOWLEDGE_PUBLICATION_STATUSES)).optional(),
    q: z.string().trim().max(120).optional(),
    page: z.coerce.number().int().min(1).max(200).optional().default(1),
    limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  }),
};

export const rejectKnowledgeValidation = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      reason: z.string().trim().min(5, 'Rejection reason must be at least 5 characters').max(500),
    })
    .strict(),
};

export const createActivityValidation = {
  body: z
    .object({
      key: slugSchema.max(80),
      name: z.string().trim().min(2).max(100),
      description: z.string().trim().max(500).optional().default(''),
      category: z.enum(ACTIVITY_CATEGORIES).optional().default('OUTDOOR'),
      isActive: z.boolean().optional().default(true),
    })
    .strict(),
};

export const updateActivityValidation = {
  params: z.object({ id: objectIdSchema }),
  body: createActivityValidation.body.partial().strict(),
};

export const createAttractionValidation = {
  body: z
    .object({
      name: z.string().trim().min(2).max(160),
      slug: slugSchema.max(180).optional(),
      destinationId: objectIdSchema,
      shortDescription: z.string().trim().min(10).max(320),
      description: z.string().trim().min(20).max(4000),
      category: z.enum(ATTRACTION_CATEGORIES),
      activityTags: z.array(z.string().trim().min(1).max(80)).max(15).optional().default([]),
      coordinates: z
        .object({
          latitude: z.coerce.number().min(-90).max(90).nullable().optional(),
          longitude: z.coerce.number().min(-180).max(180).nullable().optional(),
        })
        .optional(),
      address: z.string().trim().max(300).optional().default(''),
      accessibilityInformation: z.string().trim().max(600).optional().default(''),
      recommendedVisitDuration: z.string().trim().max(120).optional().default(''),
      recommendedSeasons: z.array(z.string().trim().max(40)).max(8).optional().default([]),
      visitorPreparationTips: z.array(z.string().trim().max(240)).max(12).optional().default([]),
      imageAssets: z.array(mediaInputSchema).max(12).optional().default([]),
      sourceMetadata: sourceMetadataInputSchema.optional(),
    })
    .strict(),
};

export const updateAttractionValidation = {
  params: z.object({ id: objectIdSchema }),
  body: createAttractionValidation.body.partial().strict(),
};

export const createGuideValidation = {
  body: z
    .object({
      destinationId: objectIdSchema,
      title: z.string().trim().min(3).max(180),
      slug: slugSchema.optional(),
      category: z.enum(GUIDE_CATEGORIES),
      content: z.string().trim().min(20).max(8000),
      preparationTips: z.array(z.string().trim().max(240)).max(15).optional().default([]),
      localTravelInformation: z.string().trim().max(2000).optional().default(''),
      safetyInformation: z.string().trim().max(2000).optional().default(''),
      accessibilityInformation: z.string().trim().max(1500).optional().default(''),
      seasonalInformation: z.string().trim().max(1500).optional().default(''),
      coverImage: mediaInputSchema.nullable().optional(),
      imageAssets: z.array(mediaInputSchema).max(8).optional().default([]),
      sourceMetadata: sourceMetadataInputSchema.optional(),
    })
    .strict(),
};

export const updateGuideValidation = {
  params: z.object({ id: objectIdSchema }),
  body: createGuideValidation.body.partial().strict(),
};

export const createBudgetValidation = {
  body: z
    .object({
      destinationId: objectIdSchema,
      currency: z.string().trim().toUpperCase().length(3).optional().default('INR'),
      budgetCategory: z.string().trim().max(80).optional().default('GENERAL'),
      budgetLevel: z.enum(BUDGET_LEVELS),
      accommodationEstimate: z.coerce.number().min(0).max(1000000),
      foodEstimate: z.coerce.number().min(0).max(500000),
      localTransportEstimate: z.coerce.number().min(0).max(500000),
      activitiesEstimate: z.coerce.number().min(0).max(500000).optional().default(0),
      dailyTotalEstimate: z.coerce.number().min(0).max(2000000).optional(),
      minimumTripDuration: z.coerce.number().int().min(1).max(60).optional().default(2),
      maximumTripDuration: z.coerce.number().int().min(1).max(90).optional().default(5),
      travelerType: z.enum(TRAVELER_TYPES).optional().default('SOLO'),
      estimationMethod: z.string().trim().max(400).optional(),
      sourceMetadata: sourceMetadataInputSchema.optional(),
    })
    .strict(),
};

export const updateBudgetValidation = {
  params: z.object({ id: objectIdSchema }),
  body: createBudgetValidation.body.partial().strict(),
};

const sampleDayInputSchema = z
  .object({
    dayNumber: z.coerce.number().int().min(1).max(60),
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().max(2000).optional().default(''),
    activities: z.array(z.string().trim().max(160)).max(20).optional().default([]),
    attractionIds: z.array(objectIdSchema).max(10).optional().default([]),
    suggestedDuration: z.string().trim().max(100).optional().default(''),
    travelNotes: z.string().trim().max(800).optional().default(''),
    image: mediaInputSchema.nullable().optional(),
  })
  .strict();

export const createSampleItineraryValidation = {
  body: z
    .object({
      destinationId: objectIdSchema,
      title: z.string().trim().min(3).max(180),
      slug: slugSchema.optional(),
      description: z.string().trim().min(10).max(2500),
      durationDays: z.coerce.number().int().min(1).max(60),
      durationNights: z.coerce.number().int().min(0).max(60),
      travelStyle: z.string().trim().max(80).optional().default('BALANCED'),
      activityTags: z.array(z.string().trim().max(80)).max(15).optional().default([]),
      budgetLevel: z.enum(BUDGET_LEVELS).optional().default('MODERATE'),
      coverImage: mediaInputSchema.nullable().optional(),
      days: z.array(sampleDayInputSchema).min(1).max(60),
      sourceMetadata: sourceMetadataInputSchema.optional(),
    })
    .strict(),
};

export const updateSampleItineraryValidation = {
  params: z.object({ id: objectIdSchema }),
  body: createSampleItineraryValidation.body.partial().strict(),
};
