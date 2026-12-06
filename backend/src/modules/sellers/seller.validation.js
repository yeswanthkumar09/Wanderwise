import { z } from 'zod';
import { mediaInputSchema } from '../../services/media.validation.js';
import {
  LISTING_CATEGORIES,
  LISTING_STATUSES,
  PACKAGE_TYPES,
  PRICING_TYPES,
  PRICING_UNITS,
} from '../marketplace/marketplaceListing.model.js';
import { INQUIRY_STATUSES } from '../marketplace/inquiry.model.js';
import { BOOKING_REQUEST_STATUSES } from '../marketplace/bookingRequest.model.js';
import { BUSINESS_TYPES, VERIFICATION_DOC_TYPES } from './sellerProfile.model.js';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier format');

export const sellerProfileUpdateValidation = {
  body: z
    .object({
      businessName: z.string().trim().min(2).max(140),
      businessDescription: z.string().trim().min(10).max(2500),
      businessType: z.enum(BUSINESS_TYPES),
      contactEmail: z.string().trim().email().max(254),
      contactPhone: z.string().trim().max(40).optional().default(''),
      website: z
        .string()
        .trim()
        .max(300)
        .refine((v) => !v || /^https?:\/\//i.test(v), 'Website must start with http:// or https://')
        .optional()
        .default(''),
      businessAddress: z.string().trim().max(300).optional().default(''),
      country: z.string().trim().min(2).max(100),
      state: z.string().trim().max(100).optional().default(''),
      city: z.string().trim().min(2).max(100),
      serviceCategories: z.array(z.enum(LISTING_CATEGORIES)).max(7).optional().default([]),
      supportedRegions: z.array(z.string().trim().min(2).max(100)).max(20).optional().default([]),
      languages: z.array(z.string().trim().min(2).max(60)).max(15).optional().default([]),
      logo: mediaInputSchema.nullable().optional(),
      coverImage: mediaInputSchema.nullable().optional(),
      submitForVerification: z.boolean().optional().default(false),
    })
    .strict(),
};

export const verificationDocUploadValidation = {
  body: z
    .object({
      documentType: z.enum(VERIFICATION_DOC_TYPES),
      notes: z.string().trim().max(300).optional().default(''),
    })
    .strict(),
};

export const docIdParamValidation = {
  params: z.object({ id: objectIdSchema }).strict(),
};

const packageItineraryDayInputSchema = z
  .object({
    dayNumber: z.coerce.number().int().min(1).max(90),
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().max(2000).optional().default(''),
    activities: z.array(z.string().trim().max(200)).max(25).optional().default([]),
    attractionIds: z.array(objectIdSchema).max(15).optional().default([]),
    suggestedDuration: z.string().trim().max(100).optional().default(''),
    location: z.string().trim().max(160).optional().default(''),
    providerNotes: z.string().trim().max(600).optional().default(''),
    images: z.array(mediaInputSchema).max(6).optional().default([]),
  })
  .strict();

const departureScheduleInputSchema = z
  .object({
    scheduleId: z.string().trim().max(100).optional(),
    startDate: z.string().trim().refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid start date'),
    endDate: z.string().trim().refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid end date'),
    capacity: z.coerce.number().int().min(1).max(200),
    minGroupSize: z.coerce.number().int().min(1).max(100).optional().default(1),
    priceOverride: z
      .object({
        amount: z.coerce.number().min(0).max(1000000).nullable().optional(),
        currency: z.string().trim().toUpperCase().max(3).optional().default(''),
      })
      .optional(),
    notes: z.string().trim().max(300).optional().default(''),
  })
  .strict();

const travelPackageDetailsInputSchema = z
  .object({
    packageType: z.enum(PACKAGE_TYPES),
    durationDays: z.coerce.number().int().min(1).max(90),
    durationNights: z.coerce.number().int().min(0).max(90),
    travelStyle: z.string().trim().max(80).optional().default(''),
    activityCategories: z.array(z.string().trim().max(80)).max(15).optional().default([]),
    itinerary: z.array(packageItineraryDayInputSchema).max(90).optional().default([]),
    departureSchedules: z.array(departureScheduleInputSchema).max(50).optional().default([]),
    flexibleDatePolicy: z
      .object({
        minAdvanceDays: z.coerce.number().int().min(0).max(365).optional().default(2),
        blackoutDates: z.array(z.string()).max(60).optional().default([]),
        allowedMonths: z.array(z.string().trim().max(20)).max(12).optional().default([]),
        notes: z.string().trim().max(600).optional().default(''),
      })
      .optional(),
    accommodationDetails: z.string().trim().max(1200).optional().default(''),
    transportationDetails: z.string().trim().max(1200).optional().default(''),
    accommodationImages: z.array(mediaInputSchema).max(6).optional().default([]),
    activityImages: z.array(mediaInputSchema).max(6).optional().default([]),
    inclusions: z.array(z.string().trim().max(200)).max(30).optional().default([]),
    exclusions: z.array(z.string().trim().max(200)).max(30).optional().default([]),
    requirements: z.array(z.string().trim().max(200)).max(20).optional().default([]),
    cancellationPolicy: z.string().trim().max(1200).optional().default(''),
    groupSize: z
      .object({
        min: z.coerce.number().int().min(1).max(100).optional().default(1),
        max: z.coerce.number().int().min(1).max(200).nullable().optional(),
      })
      .optional(),
    pricingDetails: z
      .object({
        amount: z.coerce.number().min(0).max(1000000).nullable().optional(),
        currency: z.string().trim().toUpperCase().length(3).optional().default('INR'),
        unit: z.enum(PRICING_UNITS).optional().default('PER_PERSON'),
        includesSummary: z.string().trim().max(400).optional().default(''),
        excludesSummary: z.string().trim().max(400).optional().default(''),
        isIndicative: z.boolean().optional().default(false),
      })
      .optional(),
  })
  .strict();

const listingBodyBase = {
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(160),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase kebab-case')
    .max(180)
    .optional(),
  shortDescription: z.string().trim().min(10).max(320),
  detailedDescription: z.string().trim().min(20).max(6000),
  category: z.enum(LISTING_CATEGORIES),
  subcategory: z.string().trim().max(80).optional().default(''),
  serviceLocation: z
    .object({
      country: z.string().trim().min(2).max(100),
      state: z.string().trim().max(100).optional().default(''),
      city: z.string().trim().min(2).max(100),
      meetingPoint: z.string().trim().max(240).optional().default(''),
    })
    .strict(),
  destinationId: objectIdSchema.nullable().optional(),
  serviceDuration: z
    .object({
      value: z.number().int().min(1).max(365).nullable().optional(),
      unit: z.enum(['HOURS', 'DAYS']).optional().default('HOURS'),
    })
    .strict()
    .optional(),
  groupCapacity: z
    .object({
      min: z.number().int().min(1).max(100).optional().default(1),
      max: z.number().int().min(1).max(100).nullable().optional(),
    })
    .strict()
    .optional(),
  includedServices: z.array(z.string().trim().min(2).max(200)).max(25).optional().default([]),
  excludedServices: z.array(z.string().trim().min(2).max(200)).max(25).optional().default([]),
  requirements: z.array(z.string().trim().min(2).max(200)).max(20).optional().default([]),
  importantInformation: z.string().trim().max(1200).optional().default(''),
  cancellationInformation: z.string().trim().max(800).optional().default(''),
  pricing: z
    .object({
      amount: z.number().min(0).max(1000000),
      currency: z.string().trim().toUpperCase().length(3).optional().default('USD'),
      unit: z.enum(PRICING_UNITS).optional().default('PER_PERSON'),
      description: z.string().trim().max(240).optional().default(''),
      pricingType: z.enum(PRICING_TYPES).optional().default('ESTIMATED'),
    })
    .strict(),
  coverImage: mediaInputSchema.nullable().optional(),
  gallery: z.array(mediaInputSchema).max(12).optional().default([]),
  packageDetails: travelPackageDetailsInputSchema.nullable().optional(),
};

function refineCapacity(data, ctx) {
  if (
    data.groupCapacity &&
    typeof data.groupCapacity.min === 'number' &&
    typeof data.groupCapacity.max === 'number' &&
    data.groupCapacity.min > data.groupCapacity.max
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['groupCapacity', 'max'],
      message: 'Maximum group capacity must be >= minimum',
    });
  }

  const pkg = data.packageDetails;
  if (pkg) {
    if (pkg.durationNights > pkg.durationDays) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['packageDetails', 'durationNights'],
        message: 'Duration nights cannot exceed duration days',
      });
    }
    if (pkg.groupSize?.max && pkg.groupSize.min > pkg.groupSize.max) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['packageDetails', 'groupSize', 'max'],
        message: 'Maximum group size must be >= minimum',
      });
    }
    if (pkg.packageType === 'FIXED_DEPARTURE') {
      if (!pkg.departureSchedules || pkg.departureSchedules.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['packageDetails', 'departureSchedules'],
          message: 'Fixed-departure packages require at least one departure schedule',
        });
      } else {
        pkg.departureSchedules.forEach((sched, idx) => {
          if (new Date(sched.endDate) < new Date(sched.startDate)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['packageDetails', 'departureSchedules', idx, 'endDate'],
              message: 'Departure end date must be on or after start date',
            });
          }
          if (sched.minGroupSize > sched.capacity) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['packageDetails', 'departureSchedules', idx, 'minGroupSize'],
              message: 'Minimum group size cannot exceed departure capacity',
            });
          }
        });
      }
    }
    if (pkg.packageType === 'FLEXIBLE' && pkg.departureSchedules?.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['packageDetails', 'departureSchedules'],
        message: 'Flexible packages must not include fixed departure schedules',
      });
    }
  }
}

export const createListingValidation = {
  body: z.object(listingBodyBase).strict().superRefine(refineCapacity),
};

export const updateListingValidation = {
  params: z.object({ id: objectIdSchema }).strict(),
  body: z
    .object({
      ...listingBodyBase,
      title: listingBodyBase.title.optional(),
      shortDescription: listingBodyBase.shortDescription.optional(),
      detailedDescription: listingBodyBase.detailedDescription.optional(),
      category: listingBodyBase.category.optional(),
      serviceLocation: listingBodyBase.serviceLocation.optional(),
      pricing: listingBodyBase.pricing.optional(),
      includedServices: z.array(z.string().trim().min(2).max(200)).max(25).optional(),
      excludedServices: z.array(z.string().trim().min(2).max(200)).max(25).optional(),
      requirements: z.array(z.string().trim().min(2).max(200)).max(20).optional(),
      gallery: z.array(mediaInputSchema).max(12).optional(),
      archive: z.boolean().optional(),
    })
    .strict()
    .superRefine(refineCapacity),
};

export const sellerListingsQueryValidation = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).max(500).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(20),
      status: z.enum(Object.values(LISTING_STATUSES)).optional(),
      q: z.string().trim().max(120).optional().default(''),
    })
    .strict(),
};

export const sellerInquiriesQueryValidation = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).max(500).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(20),
      status: z.enum(Object.values(INQUIRY_STATUSES)).optional(),
    })
    .strict(),
};

export const respondInquiryValidation = {
  params: z.object({ id: objectIdSchema }).strict(),
  body: z
    .object({
      responseMessage: z
        .string({ required_error: 'Response message is required' })
        .trim()
        .min(5, 'Response must be at least 5 characters')
        .max(2500),
    })
    .strict(),
};

export const sellerBookingsQueryValidation = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).max(500).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(20),
      status: z.enum(Object.values(BOOKING_REQUEST_STATUSES)).optional(),
    })
    .strict(),
};

export const respondBookingRequestValidation = {
  params: z.object({ id: objectIdSchema }).strict(),
  body: z
    .object({
      decision: z.enum(['ACCEPT', 'REJECT']),
      responseMessage: z.string().trim().max(2000).optional().default(''),
      rejectionReason: z.string().trim().max(500).optional().default(''),
    })
    .strict()
    .superRefine((data, ctx) => {
      if (data.decision === 'REJECT' && data.rejectionReason.trim().length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['rejectionReason'],
          message: 'A rejection reason (minimum 5 characters) is required when rejecting',
        });
      }
    }),
};
