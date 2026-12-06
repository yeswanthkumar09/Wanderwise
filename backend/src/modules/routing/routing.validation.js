import { z } from 'zod';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier format');

const pointSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  label: z.string().trim().max(160).optional(),
  id: z.string().trim().max(120).optional(),
});

export const calculateRouteValidation = {
  body: z.object({
    points: z.array(pointSchema).min(2).max(25),
    mode: z.string().trim().default('DRIVING'),
  }),
};

export const routeMatrixValidation = {
  body: z.object({
    locations: z.array(pointSchema).min(2).max(20),
    mode: z.string().trim().default('DRIVING'),
  }),
};

export const optimizeTripRouteValidation = {
  params: z.object({ tripId: objectIdSchema }),
  body: z.object({
    stops: z.array(pointSchema).min(2).max(25),
    mode: z.string().trim().default('DRIVING'),
    fixedStart: z.boolean().optional().default(true),
    fixedEnd: z.boolean().optional().default(false),
    lockedIndices: z.array(z.coerce.number().int().min(0).max(24)).optional().default([]),
  }),
};

export const optimizeItineraryValidation = {
  params: z.object({ tripId: objectIdSchema }),
  body: z.object({
    dayId: objectIdSchema,
    lockedActivityIds: z.array(objectIdSchema).optional().default([]),
  }),
};

export const applyItineraryOptimizationValidation = {
  params: z.object({ tripId: objectIdSchema }),
  body: z.object({
    dayId: objectIdSchema,
    orderedActivityIds: z.array(objectIdSchema).min(1),
  }),
};

export const tripFeasibilityValidation = {
  params: z.object({ tripId: objectIdSchema }),
};
