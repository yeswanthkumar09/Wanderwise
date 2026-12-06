import { z } from 'zod';
import {
  ACTIVITY_PRIORITIES,
  ACTIVITY_STATUSES,
  ACTIVITY_TYPES,
} from './itineraryActivity.model.js';
import { SUPPORTED_CURRENCIES } from '../../utils/currency.js';
import {
  TRAVEL_PACES,
  TRIP_MEMBER_ROLES,
  TRIP_STATUSES,
  TRIP_VISIBILITY,
} from './trip.model.js';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier format');

const optionalDateSchema = z
  .union([z.string().trim().min(1), z.date(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined || val === null || val === '') return null;
    const d = val instanceof Date ? val : new Date(val);
    return Number.isNaN(d.getTime()) ? 'INVALID_DATE' : d;
  })
  .refine((val) => val !== 'INVALID_DATE', { message: 'Invalid date format' });

const timeSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be in HH:mm 24-hour format')
  .nullable()
  .optional();

export const tripIdParamValidation = {
  params: z.object({
    tripId: objectIdSchema,
  }),
};

export const tripDayParamValidation = {
  params: z.object({
    tripId: objectIdSchema,
    dayId: objectIdSchema,
  }),
};

export const tripActivityParamValidation = {
  params: z.object({
    tripId: objectIdSchema,
    activityId: objectIdSchema,
  }),
};

export const tripMemberParamValidation = {
  params: z.object({
    tripId: objectIdSchema,
    memberId: objectIdSchema,
  }),
};

export const tripInvitationParamValidation = {
  params: z.object({
    tripId: objectIdSchema,
    invitationId: objectIdSchema,
  }),
};

export const invitationIdOnlyParamValidation = {
  params: z.object({
    invitationId: objectIdSchema,
  }),
};

export const tripCommentParamValidation = {
  params: z.object({
    tripId: objectIdSchema,
    commentId: objectIdSchema,
  }),
};

export const listTripsQueryValidation = {
  query: z.object({
    page: z.coerce.number().int().min(1).max(100).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
    search: z.string().trim().max(120).optional(),
    status: z.enum(Object.values(TRIP_STATUSES)).optional(),
    timeframe: z.enum(['UPCOMING', 'IN_PROGRESS', 'COMPLETED', 'DRAFT', 'ARCHIVED', 'ALL']).optional(),
    sort: z.enum(['updated_desc', 'start_asc', 'start_desc', 'created_desc']).default('updated_desc'),
  }),
};

const tripBodyBase = z.object({
  title: z.string().trim().min(2, 'Trip title must be at least 2 characters').max(160),
  description: z.string().trim().max(1200).optional().default(''),
  destinationIds: z.array(objectIdSchema).max(20).optional().default([]),
  originLocation: z
    .object({
      city: z.string().trim().max(100).optional().default(''),
      country: z.string().trim().max(100).optional().default(''),
      label: z.string().trim().max(200).optional().default(''),
    })
    .optional()
    .default({}),
  startDate: optionalDateSchema,
  endDate: optionalDateSchema,
  travelerCount: z.coerce.number().int().min(1, 'At least 1 traveler is required').max(50).default(1),
  visibility: z.enum(Object.values(TRIP_VISIBILITY)).default(TRIP_VISIBILITY.PRIVATE),
  status: z
    .enum([TRIP_STATUSES.DRAFT, TRIP_STATUSES.PLANNING, TRIP_STATUSES.READY])
    .default(TRIP_STATUSES.PLANNING),
  budget: z
    .object({
      estimatedTotal: z.coerce.number().min(0).max(100000000).default(0),
      currency: z.enum(SUPPORTED_CURRENCIES).default('USD'),
      allocationPreferences: z.array(z.string().trim().min(1).max(60)).max(12).optional().default([]),
    })
    .optional()
    .default({ estimatedTotal: 0, currency: 'USD', allocationPreferences: [] }),
  travelPreferences: z
    .object({
      styles: z.array(z.string().trim().min(1).max(50)).max(15).optional().default([]),
      pace: z.enum(TRAVEL_PACES).default('BALANCED'),
      accessibilityNotes: z.string().trim().max(500).optional().default(''),
    })
    .optional()
    .default({ styles: [], pace: 'BALANCED', accessibilityNotes: '' }),
  coverImage: z
    .object({
      url: z.string().trim().max(1000).optional().default(''),
      publicId: z.string().trim().max(255).optional().default(''),
      altText: z.string().trim().max(240).optional().default(''),
    })
    .optional(),
});

export const createTripValidation = {
  body: tripBodyBase.superRefine((data, ctx) => {
    if (data.status !== TRIP_STATUSES.DRAFT && (!data.startDate || !data.endDate)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['startDate'],
        message: 'Start date and end date are required unless saving as DRAFT.',
      });
    }
    if (data.startDate && data.endDate && data.endDate < data.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'End date cannot precede start date.',
      });
    }
  }),
};

export const updateTripValidation = {
  params: z.object({ tripId: objectIdSchema }),
  body: z
    .object({
      title: z.string().trim().min(2).max(160).optional(),
      description: z.string().trim().max(1200).optional(),
      destinationIds: z.array(objectIdSchema).max(20).optional(),
      originLocation: z
        .object({
          city: z.string().trim().max(100).optional(),
          country: z.string().trim().max(100).optional(),
          label: z.string().trim().max(200).optional(),
        })
        .optional(),
      startDate: optionalDateSchema,
      endDate: optionalDateSchema,
      travelerCount: z.coerce.number().int().min(1).max(50).optional(),
      visibility: z.enum(Object.values(TRIP_VISIBILITY)).optional(),
      status: z
        .enum([
          TRIP_STATUSES.DRAFT,
          TRIP_STATUSES.PLANNING,
          TRIP_STATUSES.READY,
          TRIP_STATUSES.COMPLETED,
          TRIP_STATUSES.CANCELLED,
        ])
        .optional(),
      budget: z
        .object({
          estimatedTotal: z.coerce.number().min(0).max(100000000).optional(),
          currency: z.enum(SUPPORTED_CURRENCIES).optional(),
          allocationPreferences: z.array(z.string().trim().min(1).max(60)).max(12).optional(),
        })
        .optional(),
      travelPreferences: z
        .object({
          styles: z.array(z.string().trim().min(1).max(50)).max(15).optional(),
          pace: z.enum(TRAVEL_PACES).optional(),
          accessibilityNotes: z.string().trim().max(500).optional(),
        })
        .optional(),
      coverImage: z
        .object({
          url: z.string().trim().max(1000).optional(),
          publicId: z.string().trim().max(255).optional(),
          altText: z.string().trim().max(240).optional(),
        })
        .optional(),
    })
    .superRefine((data, ctx) => {
      if (data.startDate && data.endDate && data.endDate < data.startDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['endDate'],
          message: 'End date cannot precede start date.',
        });
      }
    }),
};

export const updateBudgetValidation = {
  params: z.object({ tripId: objectIdSchema }),
  body: z.object({
    estimatedTotal: z.coerce.number().min(0).max(100000000),
    currency: z.enum(SUPPORTED_CURRENCIES),
    allocationPreferences: z.array(z.string().trim().min(1).max(60)).max(12).optional(),
  }),
};

export const updateDayValidation = {
  params: z.object({ tripId: objectIdSchema, dayId: objectIdSchema }),
  body: z.object({
    title: z.string().trim().max(160).optional(),
    description: z.string().trim().max(1000).optional(),
    notes: z.string().trim().max(2000).optional(),
  }),
};

export const addActivityValidation = {
  params: z.object({ tripId: objectIdSchema }),
  body: z
    .object({
      dayId: objectIdSchema,
      title: z.string().trim().min(1, 'Activity title is required').max(160),
      description: z.string().trim().max(2000).optional().default(''),
      activityType: z.enum(ACTIVITY_TYPES).default('CUSTOM'),
      startTime: timeSchema,
      endTime: timeSchema,
      durationMinutes: z.coerce.number().int().min(1).max(10080).nullable().optional(),
      locationName: z.string().trim().max(200).optional().default(''),
      coordinates: z
        .object({
          lat: z.coerce.number().min(-90).max(90).nullable().optional(),
          lng: z.coerce.number().min(-180).max(180).nullable().optional(),
        })
        .optional(),
      destinationId: objectIdSchema.nullable().optional(),
      listingId: objectIdSchema.nullable().optional(),
      customLocation: z
        .object({
          address: z.string().trim().max(240).optional().default(''),
          city: z.string().trim().max(100).optional().default(''),
          country: z.string().trim().max(100).optional().default(''),
        })
        .optional(),
      estimatedCost: z.coerce.number().min(0).max(100000000).default(0),
      currency: z.enum(SUPPORTED_CURRENCIES).optional(),
      notes: z.string().trim().max(2000).optional().default(''),
      priority: z.enum(ACTIVITY_PRIORITIES).optional().default('MEDIUM'),
      coverImageUrl: z.string().trim().max(1000).optional().default(''),
    })
    .superRefine((data, ctx) => {
      if (data.endTime && !data.startTime) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['startTime'],
          message: 'Start time is required when end time is specified.',
        });
      }
      if (data.startTime && data.endTime && data.endTime <= data.startTime) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['endTime'],
          message: 'End time must be after start time.',
        });
      }
    }),
};

export const updateActivityValidation = {
  params: z.object({ tripId: objectIdSchema, activityId: objectIdSchema }),
  body: z
    .object({
      title: z.string().trim().min(1).max(160).optional(),
      description: z.string().trim().max(2000).optional(),
      activityType: z.enum(ACTIVITY_TYPES).optional(),
      startTime: timeSchema,
      endTime: timeSchema,
      durationMinutes: z.coerce.number().int().min(1).max(10080).nullable().optional(),
      locationName: z.string().trim().max(200).optional(),
      coordinates: z
        .object({
          lat: z.coerce.number().min(-90).max(90).nullable().optional(),
          lng: z.coerce.number().min(-180).max(180).nullable().optional(),
        })
        .optional(),
      customLocation: z
        .object({
          address: z.string().trim().max(240).optional(),
          city: z.string().trim().max(100).optional(),
          country: z.string().trim().max(100).optional(),
        })
        .optional(),
      estimatedCost: z.coerce.number().min(0).max(100000000).optional(),
      currency: z.enum(SUPPORTED_CURRENCIES).optional(),
      notes: z.string().trim().max(2000).optional(),
      status: z.enum(ACTIVITY_STATUSES).optional(),
      priority: z.enum(ACTIVITY_PRIORITIES).optional(),
      coverImageUrl: z.string().trim().max(1000).optional(),
    })
    .superRefine((data, ctx) => {
      if (data.startTime && data.endTime && data.endTime <= data.startTime) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['endTime'],
          message: 'End time must be after start time.',
        });
      }
    }),
};

export const reorderActivitiesValidation = {
  params: z.object({ tripId: objectIdSchema, dayId: objectIdSchema }),
  body: z.object({
    orderedActivityIds: z.array(objectIdSchema).min(1).max(200),
  }),
};

export const moveActivityValidation = {
  params: z.object({ tripId: objectIdSchema, activityId: objectIdSchema }),
  body: z.object({
    targetDayId: objectIdSchema,
    targetOrder: z.coerce.number().int().min(0).max(500).optional(),
  }),
};

export const inviteMemberValidation = {
  params: z.object({ tripId: objectIdSchema }),
  body: z.object({
    email: z.string().trim().email('Valid email address is required').max(254),
    role: z.enum([TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER]).default(TRIP_MEMBER_ROLES.VIEWER),
  }),
};

export const updateMemberRoleValidation = {
  params: z.object({ tripId: objectIdSchema, memberId: objectIdSchema }),
  body: z.object({
    role: z.enum([TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER]),
  }),
};

export const tokenActionValidation = {
  body: z.object({
    token: z.string().trim().min(16).max(256),
  }),
};

export const listCommentsQueryValidation = {
  params: z.object({ tripId: objectIdSchema }),
  query: z.object({
    page: z.coerce.number().int().min(1).max(100).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(30),
  }),
};

export const createCommentValidation = {
  params: z.object({ tripId: objectIdSchema }),
  body: z.object({
    body: z.string().trim().min(1, 'Comment cannot be empty').max(2000),
    parentCommentId: objectIdSchema.nullable().optional(),
  }),
};

export const updateCommentValidation = {
  params: z.object({ tripId: objectIdSchema, commentId: objectIdSchema }),
  body: z.object({
    body: z.string().trim().min(1, 'Comment cannot be empty').max(2000),
  }),
};

export const updateActivityStatusValidation = {
  params: z.object({ tripId: objectIdSchema, activityId: objectIdSchema }),
  body: z.object({
    status: z.enum(ACTIVITY_STATUSES),
  }),
};
