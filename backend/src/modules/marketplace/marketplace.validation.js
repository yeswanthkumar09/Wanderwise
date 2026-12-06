import { z } from 'zod';
import { BOOKING_REQUEST_STATUSES } from './bookingRequest.model.js';
import { INQUIRY_STATUSES } from './inquiry.model.js';
import { LISTING_CATEGORIES, PACKAGE_TYPES } from './marketplaceListing.model.js';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier format');

export const publicListingsQueryValidation = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).max(500).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(12),
      q: z.string().trim().max(120).optional().default(''),
      category: z.enum(LISTING_CATEGORIES).optional(),
      destinationId: objectIdSchema.optional(),
      country: z.string().trim().max(100).optional().default(''),
      city: z.string().trim().max(100).optional().default(''),
      minPrice: z.coerce.number().min(0).max(1000000).optional(),
      maxPrice: z.coerce.number().min(0).max(1000000).optional(),
      durationUnit: z.enum(['HOURS', 'DAYS']).optional(),
      maxDuration: z.coerce.number().int().min(1).max(365).optional(),
      minDuration: z.coerce.number().int().min(1).max(90).optional(),
      packageType: z.enum(PACKAGE_TYPES).optional(),
      departureFrom: z
        .string()
        .trim()
        .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid departureFrom date')
        .optional(),
      departureTo: z
        .string()
        .trim()
        .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid departureTo date')
        .optional(),
      travelStyle: z.string().trim().max(80).optional(),
      activityCategory: z.string().trim().max(80).optional(),
      groupSize: z.coerce.number().int().min(1).max(200).optional(),
      sort: z.enum(['newest', 'price_asc', 'price_desc', 'title_asc']).default('newest'),
    })
    .strict(),
};

export const listingSlugParamValidation = {
  params: z
    .object({
      slug: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Invalid listing slug'),
    })
    .strict(),
};

export const sellerIdParamValidation = {
  params: z.object({ sellerId: objectIdSchema }).strict(),
};

export const listingIdParamValidation = {
  params: z.object({ listingId: objectIdSchema }).strict(),
};

export const recordIdParamValidation = {
  params: z.object({ id: objectIdSchema }).strict(),
};

export const createInquiryValidation = {
  params: z.object({ listingId: objectIdSchema }).strict(),
  body: z
    .object({
      subject: z.string().trim().min(3).max(160),
      message: z.string().trim().min(10).max(2000),
    })
    .strict(),
};

export const customerInquiriesQueryValidation = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).max(500).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(20),
      status: z.enum(Object.values(INQUIRY_STATUSES)).optional(),
    })
    .strict(),
};

export const createBookingRequestValidation = {
  params: z.object({ listingId: objectIdSchema }).strict(),
  body: z
    .object({
      requestedDate: z
        .string({ required_error: 'Requested date is required' })
        .trim()
        .refine((val) => !Number.isNaN(Date.parse(val)), 'Invalid requested date')
        .optional(),
      requestedEndDate: z
        .string()
        .trim()
        .refine((val) => !Number.isNaN(Date.parse(val)), 'Invalid requested end date')
        .optional(),
      departureScheduleId: z.string().trim().max(100).optional(),
      requestedGroupSize: z.coerce.number().int().min(1).max(200),
      customerMessage: z.string().trim().max(1500).optional().default(''),
    })
    .strict(),
};

export const customerBookingsQueryValidation = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).max(500).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(20),
      status: z.enum(Object.values(BOOKING_REQUEST_STATUSES)).optional(),
    })
    .strict(),
};
