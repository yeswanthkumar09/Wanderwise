import { z } from 'zod';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../audit/auditLog.model.js';
import { DESTINATION_STATUSES } from '../destinations/destination.model.js';
import {
  MEDIA_SOURCE_TYPES,
  MEDIA_VERIFICATION_STATUSES,
} from '../destinations/mediaAsset.model.js';
import {
  LISTING_CATEGORIES,
  LISTING_STATUSES,
} from '../marketplace/marketplaceListing.model.js';
import { SELLER_APPLICATION_STATUSES, USER_ROLES, USER_STATUSES } from '../users/user.model.js';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier format');

export const adminDestinationsQueryValidation = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).max(500).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(20),
      status: z.enum(Object.values(DESTINATION_STATUSES)).optional(),
      q: z.string().trim().max(120).optional().default(''),
      country: z.string().trim().max(100).optional().default(''),
    })
    .strict(),
};

export const adminUsersQueryValidation = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).max(500).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(20),
      q: z.string().trim().max(120).optional().default(''),
      role: z.enum(Object.values(USER_ROLES)).optional(),
      status: z.enum(Object.values(USER_STATUSES)).optional(),
    })
    .strict(),
};

export const adminUserIdParamValidation = {
  params: z.object({ id: objectIdSchema }).strict(),
};

export const updateUserStatusValidation = {
  params: z.object({ id: objectIdSchema }).strict(),
  body: z
    .object({
      status: z.enum(Object.values(USER_STATUSES)),
      reason: z.string().trim().max(400).optional().default(''),
    })
    .strict(),
};

export const sellerVerificationsQueryValidation = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).max(500).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(20),
      status: z
        .enum([
          SELLER_APPLICATION_STATUSES.PENDING_VERIFICATION,
          SELLER_APPLICATION_STATUSES.VERIFIED,
          SELLER_APPLICATION_STATUSES.REJECTED,
        ])
        .optional(),
      q: z.string().trim().max(120).optional().default(''),
    })
    .strict(),
};

export const rejectSellerValidation = {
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

export const auditLogsQueryValidation = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).max(500).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(25),
      action: z.enum(Object.values(AUDIT_ACTIONS)).optional(),
      entityType: z.enum(Object.values(AUDIT_ENTITY_TYPES)).optional(),
      actorId: objectIdSchema.optional(),
      entityId: z.string().trim().max(160).optional(),
      from: z.string().datetime().optional(),
      to: z.string().datetime().optional(),
    })
    .strict(),
};

export const deleteMediaValidation = {
  body: z
    .object({
      publicId: z.string().trim().min(1).max(255),
    })
    .strict(),
};

export const adminMediaQueryValidation = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).max(500).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(24),
      verificationStatus: z.enum(MEDIA_VERIFICATION_STATUSES).optional(),
      sourceType: z.enum(MEDIA_SOURCE_TYPES).optional(),
      destinationId: objectIdSchema.optional(),
      attractionId: objectIdSchema.optional(),
      q: z.string().trim().max(120).optional().default(''),
    })
    .strict(),
};

export const adminModerateMediaValidation = {
  params: z.object({ id: objectIdSchema }).strict(),
  body: z
    .object({
      verificationStatus: z.enum(MEDIA_VERIFICATION_STATUSES).optional(),
      moderationReason: z.string().trim().max(500).optional(),
      altText: z.string().trim().max(240).optional(),
      caption: z.string().trim().max(400).optional(),
      sourceType: z.enum(MEDIA_SOURCE_TYPES).optional(),
      sourceUrl: z.string().trim().max(1000).optional(),
      attribution: z.string().trim().max(300).optional(),
      license: z.string().trim().max(160).optional(),
      destinationId: objectIdSchema.nullable().optional(),
      attractionId: objectIdSchema.nullable().optional(),
    })
    .strict(),
};

export const adminSellerDocParamValidation = {
  params: z.object({ id: objectIdSchema, docId: objectIdSchema }).strict(),
};

export const adminListingsQueryValidation = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).max(500).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(20),
      status: z.enum(Object.values(LISTING_STATUSES)).optional(),
      category: z.enum(LISTING_CATEGORIES).optional(),
      sellerId: objectIdSchema.optional(),
      q: z.string().trim().max(120).optional().default(''),
    })
    .strict(),
};

export const adminListingReasonValidation = {
  params: z.object({ id: objectIdSchema }).strict(),
  body: z
    .object({
      reason: z
        .string({ required_error: 'Moderation reason is required' })
        .trim()
        .min(5, 'Moderation reason must be at least 5 characters')
        .max(500),
    })
    .strict(),
};
