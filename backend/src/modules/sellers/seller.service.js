import mongoose from 'mongoose';
import { runWithOptionalTransaction } from '../../database/connection.js';
import {
  buildAuthorizedPrivateDocAccess,
  deletePrivateMediaAsset,
  resolveVerifiedMedia,
  resolveVerifiedPackageMedia,
  uploadPrivateVerificationDocument,
} from '../../services/media.service.js';
import { AppError } from '../../utils/AppError.js';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../audit/auditLog.model.js';
import { recordAuditLog } from '../audit/audit.service.js';
import { Destination, DESTINATION_STATUSES } from '../destinations/destination.model.js';
import { BOOKING_REQUEST_STATUSES, BookingRequest } from '../marketplace/bookingRequest.model.js';
import { INQUIRY_STATUSES, Inquiry } from '../marketplace/inquiry.model.js';
import { LISTING_STATUSES, MarketplaceListing } from '../marketplace/marketplaceListing.model.js';
import { NOTIFICATION_TYPES } from '../notifications/notification.model.js';
import { createNotification } from '../notifications/notification.service.js';
import { SELLER_APPLICATION_STATUSES, USER_ROLES, User } from '../users/user.model.js';
import { SellerProfile } from './sellerProfile.model.js';

const MATERIAL_LISTING_FIELDS = [
  'title',
  'shortDescription',
  'detailedDescription',
  'category',
  'serviceLocation',
  'serviceDuration',
  'groupCapacity',
  'includedServices',
  'excludedServices',
  'cancellationInformation',
  'pricing',
  'packageDetails',
];

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function slugifyTitle(title) {
  return String(title)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 140);
}

export function serializeSellerProfileForOwner(profile) {
  return {
    id: String(profile._id),
    userId: String(profile.userId),
    businessName: profile.businessName || '',
    businessDescription: profile.businessDescription || '',
    businessType: profile.businessType || '',
    contactEmail: profile.contactEmail || '',
    contactPhone: profile.contactPhone || '',
    website: profile.website || '',
    businessAddress: profile.businessAddress || '',
    country: profile.country || '',
    state: profile.state || '',
    city: profile.city || '',
    verificationStatus: profile.verificationStatus,
    submittedDocuments: (profile.submittedDocuments || []).map((doc) => ({
      id: String(doc._id),
      documentType: doc.documentType,
      originalFilename: doc.originalFilename,
      mimeType: doc.mimeType,
      bytes: doc.bytes,
      provider: doc.provider,
      notes: doc.notes || '',
      uploadedAt: doc.uploadedAt,
    })),
    submittedAt: profile.submittedAt,
    reviewedAt: profile.reviewedAt,
    rejectionReason: profile.rejectionReason || '',
    logo: profile.logo || null,
    coverImage: profile.coverImage || null,
    serviceCategories: profile.serviceCategories || [],
    supportedRegions: profile.supportedRegions || [],
    languages: profile.languages || [],
    profileCompleted: Boolean(profile.profileCompleted),
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}

export function serializeListingForSeller(doc) {
  return {
    id: String(doc._id),
    sellerId: String(doc.sellerId),
    sellerProfileId: String(doc.sellerProfileId),
    title: doc.title,
    slug: doc.slug,
    shortDescription: doc.shortDescription,
    detailedDescription: doc.detailedDescription,
    category: doc.category,
    subcategory: doc.subcategory || '',
    serviceLocation: doc.serviceLocation,
    destinationId: doc.destinationId ? String(doc.destinationId) : null,
    serviceDuration: doc.serviceDuration || null,
    groupCapacity: doc.groupCapacity || null,
    includedServices: doc.includedServices || [],
    excludedServices: doc.excludedServices || [],
    requirements: doc.requirements || [],
    importantInformation: doc.importantInformation || '',
    cancellationInformation: doc.cancellationInformation || '',
    pricing: doc.pricing,
    coverImage: doc.coverImage || null,
    gallery: doc.gallery || [],
    packageDetails: doc.packageDetails || null,
    status: doc.status,
    moderationReason: doc.moderationReason || '',
    moderatedAt: doc.moderatedAt,
    publishedAt: doc.publishedAt,
    reviewHistory: (doc.reviewHistory || []).map((r) => ({
      action: r.action,
      fromStatus: r.fromStatus,
      toStatus: r.toStatus,
      reason: r.reason || '',
      actorRole: r.actorRole,
      at: r.at,
    })),
    viewCount: doc.viewCount || 0,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export async function getOrCreateSellerProfile(userId) {
  let profile = await SellerProfile.findOne({ userId });
  const user = await User.findById(userId).select('name email sellerApplicationStatus sellerRejectionReason');
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'Seller account not found');
  }

  if (!profile) {
    profile = await SellerProfile.create({
      userId,
      businessName: user.name,
      contactEmail: user.email,
      verificationStatus:
        user.sellerApplicationStatus && user.sellerApplicationStatus !== 'NONE'
          ? user.sellerApplicationStatus
          : 'UNSUBMITTED',
      rejectionReason: user.sellerRejectionReason || '',
    });
  } else if (
    user.sellerApplicationStatus &&
    user.sellerApplicationStatus !== 'NONE' &&
    profile.verificationStatus !== user.sellerApplicationStatus
  ) {
    profile.verificationStatus = user.sellerApplicationStatus;
    profile.rejectionReason = user.sellerRejectionReason || '';
    await profile.save();
  }

  return profile;
}

export async function getSellerProfileForOwner(userId) {
  const profile = await getOrCreateSellerProfile(userId);
  return serializeSellerProfileForOwner(profile);
}

export async function upsertSellerProfile({ userId, actorRole, payload, requestId }) {
  const profile = await getOrCreateSellerProfile(userId);

  if (payload.logo !== undefined || payload.coverImage !== undefined) {
    const media = await resolveVerifiedMedia({
      coverImage: payload.coverImage,
      gallery: payload.logo ? [payload.logo] : undefined,
      allowedOwnerId: userId,
    });
    if (payload.coverImage !== undefined) {
      profile.coverImage = media.coverImage ?? null;
    }
    if (payload.logo !== undefined) {
      profile.logo = payload.logo === null ? null : media.gallery?.[0] ?? null;
    }
  }

  const fields = [
    'businessName',
    'businessDescription',
    'businessType',
    'contactEmail',
    'contactPhone',
    'website',
    'businessAddress',
    'country',
    'state',
    'city',
    'serviceCategories',
    'supportedRegions',
    'languages',
  ];

  for (const field of fields) {
    if (payload[field] !== undefined) {
      profile[field] = payload[field];
    }
  }

  // Seller can submit/resubmit for review if they have at least 1 verification document,
  // but can NEVER self-verify!
  if (payload.submitForVerification) {
    if (!profile.submittedDocuments || profile.submittedDocuments.length === 0) {
      throw new AppError(
        400,
        'VERIFICATION_DOCS_REQUIRED',
        'Upload at least one verification document before submitting for review'
      );
    }
    if (profile.verificationStatus !== SELLER_APPLICATION_STATUSES.VERIFIED) {
      profile.verificationStatus = SELLER_APPLICATION_STATUSES.PENDING_VERIFICATION;
      profile.submittedAt = new Date();
      profile.rejectionReason = '';
    }
  }

  await runWithOptionalTransaction(async (session) => {
    await profile.save(session ? { session } : undefined);
    if (payload.submitForVerification && profile.verificationStatus === SELLER_APPLICATION_STATUSES.PENDING_VERIFICATION) {
      await User.updateOne(
        { _id: userId, role: USER_ROLES.SELLER },
        {
          $set: {
            sellerApplicationStatus: SELLER_APPLICATION_STATUSES.PENDING_VERIFICATION,
            sellerRejectionReason: '',
          },
        },
        session ? { session } : undefined
      );
    }
  });

  await recordAuditLog({
    actorId: userId,
    actorRole,
    action: AUDIT_ACTIONS.SELLER_PROFILE_UPDATED,
    entityType: AUDIT_ENTITY_TYPES.SELLER,
    entityId: String(userId),
    changedFields: Object.keys(payload),
    metadata: { verificationStatus: profile.verificationStatus },
    requestId,
  });

  return serializeSellerProfileForOwner(profile);
}

export async function addVerificationDocument({
  userId,
  actorRole,
  file,
  documentType,
  notes = '',
  requestId,
}) {
  const profile = await getOrCreateSellerProfile(userId);

  if (profile.submittedDocuments.length >= 10) {
    throw new AppError(
      400,
      'MAX_DOCUMENTS_REACHED',
      'Maximum of 10 verification documents allowed per seller'
    );
  }

  const uploaded = await uploadPrivateVerificationDocument({
    file,
    actorId: userId,
    actorRole,
    requestId,
  });

  profile.submittedDocuments.push({
    documentType,
    originalFilename: file.originalname || 'verification-document',
    mimeType: uploaded.mimeType,
    bytes: uploaded.bytes,
    publicId: uploaded.publicId,
    provider: uploaded.provider,
    notes,
    uploadedAt: new Date(),
  });

  if (profile.verificationStatus === 'UNSUBMITTED' || profile.verificationStatus === SELLER_APPLICATION_STATUSES.REJECTED) {
    profile.verificationStatus = SELLER_APPLICATION_STATUSES.PENDING_VERIFICATION;
    profile.submittedAt = new Date();
    profile.rejectionReason = '';
    await User.updateOne(
      { _id: userId },
      {
        $set: {
          sellerApplicationStatus: SELLER_APPLICATION_STATUSES.PENDING_VERIFICATION,
          sellerRejectionReason: '',
        },
      }
    );
  }

  await profile.save();
  return serializeSellerProfileForOwner(profile);
}

export async function removeVerificationDocument({ userId, actorRole, documentId, requestId }) {
  const profile = await getOrCreateSellerProfile(userId);
  const docIndex = profile.submittedDocuments.findIndex((d) => String(d._id) === String(documentId));
  if (docIndex === -1) {
    throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Verification document not found');
  }

  const [removed] = profile.submittedDocuments.splice(docIndex, 1);
  await profile.save();

  await deletePrivateMediaAsset({ publicId: removed.publicId });

  await recordAuditLog({
    actorId: userId,
    actorRole,
    action: AUDIT_ACTIONS.VERIFICATION_DOC_DELETED,
    entityType: AUDIT_ENTITY_TYPES.SELLER,
    entityId: String(userId),
    changedFields: ['submittedDocuments'],
    metadata: { documentType: removed.documentType },
    requestId,
  });

  return serializeSellerProfileForOwner(profile);
}

export async function getVerificationStatusSummary(userId) {
  const profile = await getOrCreateSellerProfile(userId);
  const user = await User.findById(userId).select(
    'sellerApplicationStatus sellerRejectionReason sellerVerificationHistory'
  );
  return {
    verificationStatus: profile.verificationStatus,
    authoritativeUserStatus: user?.sellerApplicationStatus || 'NONE',
    profileCompleted: Boolean(profile.profileCompleted),
    documentsCount: profile.submittedDocuments.length,
    submittedAt: profile.submittedAt,
    reviewedAt: profile.reviewedAt,
    rejectionReason: profile.rejectionReason || user?.sellerRejectionReason || '',
    history: (user?.sellerVerificationHistory || []).map((h) => ({
      decision: h.decision,
      reason: h.reason || '',
      reviewedAt: h.reviewedAt,
    })),
  };
}

export async function getSellerVerificationDocumentAccess({ sellerUserId, documentId }) {
  const profile = await SellerProfile.findOne({ userId: sellerUserId });
  if (!profile) {
    throw new AppError(404, 'SELLER_PROFILE_NOT_FOUND', 'Seller profile not found');
  }
  const doc = profile.submittedDocuments.id(documentId);
  if (!doc) {
    throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Verification document not found');
  }
  return buildAuthorizedPrivateDocAccess(doc);
}

// =========================================================================
// Seller Listing CRUD & Submission
// =========================================================================

export async function listSellerListings({ sellerId, page = 1, limit = 20, status, q }) {
  const filter = { sellerId };
  if (status) filter.status = status;
  if (q) {
    const safePattern = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ title: safePattern }, { 'serviceLocation.city': safePattern }];
  }

  const skip = (page - 1) * limit;
  const [docs, total] = await Promise.all([
    MarketplaceListing.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).lean(),
    MarketplaceListing.countDocuments(filter),
  ]);

  return {
    items: docs.map(serializeListingForSeller),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function findOwnedListingOrThrow(listingId, sellerId) {
  const listing = await MarketplaceListing.findById(listingId);
  if (!listing) {
    throw new AppError(404, 'LISTING_NOT_FOUND', 'Listing not found');
  }
  if (String(listing.sellerId) !== String(sellerId)) {
    throw new AppError(
      403,
      'LISTING_FORBIDDEN',
      'You do not have permission to access or modify another seller\'s listing'
    );
  }
  return listing;
}

export async function getSellerListing({ listingId, sellerId }) {
  const listing = await findOwnedListingOrThrow(listingId, sellerId);
  return serializeListingForSeller(listing);
}

export async function createSellerListing({ sellerId, actorRole, payload, requestId }) {
  const profile = await getOrCreateSellerProfile(sellerId);

  if (payload.destinationId) {
    const destExists = await Destination.exists({
      _id: payload.destinationId,
      status: DESTINATION_STATUSES.PUBLISHED,
    });
    if (!destExists) {
      throw new AppError(
        400,
        'INVALID_DESTINATION',
        'Referenced destination does not exist or is not published'
      );
    }
  }

  const baseSlug = payload.slug || slugifyTitle(payload.title);
  if (!baseSlug) {
    throw new AppError(400, 'INVALID_SLUG', 'Unable to generate valid listing slug');
  }

  const slugExists = await MarketplaceListing.exists({ slug: baseSlug });
  if (slugExists) {
    throw new AppError(409, 'DUPLICATE_SLUG', `A listing with slug '${baseSlug}' already exists`);
  }

  const media = await resolveVerifiedMedia({
    coverImage: payload.coverImage,
    gallery: payload.gallery,
    allowedOwnerId: sellerId,
    disallowAiGenerated: true,
  });

  const resolvedPackageDetails = payload.packageDetails
    ? await resolveVerifiedPackageMedia({
        packageDetails: payload.packageDetails,
        allowedOwnerId: sellerId,
      })
    : null;

  const listing = await MarketplaceListing.create({
    ...payload,
    ...(payload.packageDetails !== undefined ? { packageDetails: resolvedPackageDetails } : {}),
    slug: baseSlug,
    sellerId,
    sellerProfileId: profile._id,
    coverImage: media.coverImage ?? null,
    gallery: media.gallery ?? [],
    status: LISTING_STATUSES.DRAFT,
    reviewHistory: [
      {
        action: 'CREATED',
        fromStatus: 'NONE',
        toStatus: LISTING_STATUSES.DRAFT,
        actorId: sellerId,
        actorRole,
        at: new Date(),
      },
    ],
  });

  await recordAuditLog({
    actorId: sellerId,
    actorRole,
    action: AUDIT_ACTIONS.LISTING_CREATED,
    entityType: AUDIT_ENTITY_TYPES.LISTING,
    entityId: String(listing._id),
    changedFields: ['title', 'category', 'status'],
    metadata: { slug: listing.slug, status: listing.status },
    requestId,
  });

  return serializeListingForSeller(listing);
}

export async function updateSellerListing({
  listingId,
  sellerId,
  actorRole,
  payload,
  requestId,
}) {
  const listing = await findOwnedListingOrThrow(listingId, sellerId);

  if (listing.status === LISTING_STATUSES.SUSPENDED) {
    throw new AppError(
      403,
      'LISTING_SUSPENDED_EDIT_FORBIDDEN',
      'Suspended listings cannot be edited or republished without administrator reinstatement'
    );
  }

  if (payload.slug && payload.slug !== listing.slug) {
    const slugExists = await MarketplaceListing.exists({
      slug: payload.slug,
      _id: { $ne: listing._id },
    });
    if (slugExists) {
      throw new AppError(
        409,
        'DUPLICATE_SLUG',
        `A listing with slug '${payload.slug}' already exists`
      );
    }
  }

  if (payload.destinationId) {
    const destExists = await Destination.exists({
      _id: payload.destinationId,
      status: DESTINATION_STATUSES.PUBLISHED,
    });
    if (!destExists) {
      throw new AppError(400, 'INVALID_DESTINATION', 'Destination must be published');
    }
  }

  if (payload.coverImage !== undefined || payload.gallery !== undefined) {
    const media = await resolveVerifiedMedia({
      coverImage: payload.coverImage,
      gallery: payload.gallery,
      allowedOwnerId: sellerId,
      disallowAiGenerated: true,
    });
    if (media.coverImage !== undefined) listing.coverImage = media.coverImage;
    if (media.gallery !== undefined) listing.gallery = media.gallery;
  }

  if (payload.packageDetails) {
    payload.packageDetails = await resolveVerifiedPackageMedia({
      packageDetails: payload.packageDetails,
      allowedOwnerId: sellerId,
    });
  }

  const changedFields = Object.keys(payload);
  const materialChange = changedFields.some((f) => MATERIAL_LISTING_FIELDS.includes(f));

  for (const [key, value] of Object.entries(payload)) {
    if (key === 'coverImage' || key === 'gallery' || key === 'archive') continue;
    if (key === 'pricing' && value) {
      listing.pricing = { ...value, lastReviewedAt: new Date() };
    } else {
      listing[key] = value;
    }
  }

  const previousStatus = listing.status;

  if (payload.archive === true) {
    listing.status = LISTING_STATUSES.ARCHIVED;
    listing.reviewHistory.push({
      action: 'ARCHIVED_BY_SELLER',
      fromStatus: previousStatus,
      toStatus: LISTING_STATUSES.ARCHIVED,
      actorId: sellerId,
      actorRole,
      at: new Date(),
    });
  } else if (previousStatus === LISTING_STATUSES.PUBLISHED && materialChange) {
    // Material edits on published listings require fresh admin moderation
    listing.status = LISTING_STATUSES.PENDING_REVIEW;
    listing.reviewHistory.push({
      action: 'MATERIAL_EDIT_REQUIRES_REVIEW',
      fromStatus: previousStatus,
      toStatus: LISTING_STATUSES.PENDING_REVIEW,
      reason: 'Material service or pricing details updated',
      actorId: sellerId,
      actorRole,
      at: new Date(),
    });
  }

  await listing.save();

  await recordAuditLog({
    actorId: sellerId,
    actorRole,
    action: AUDIT_ACTIONS.LISTING_UPDATED,
    entityType: AUDIT_ENTITY_TYPES.LISTING,
    entityId: String(listing._id),
    changedFields,
    metadata: { previousStatus, nextStatus: listing.status },
    requestId,
  });

  return serializeListingForSeller(listing);
}

export async function submitListingForReview({ listingId, sellerId, actorRole, requestId }) {
  const listing = await findOwnedListingOrThrow(listingId, sellerId);

  if (![LISTING_STATUSES.DRAFT, LISTING_STATUSES.REJECTED].includes(listing.status)) {
    throw new AppError(
      400,
      'INVALID_STATUS_TRANSITION',
      `Only DRAFT or REJECTED listings may be submitted for review (current: ${listing.status})`
    );
  }

  if (listing.category === 'TRAVEL_PACKAGES') {
    const pkg = listing.packageDetails;
    if (!pkg || !pkg.packageType) {
      throw new AppError(
        400,
        'PACKAGE_DETAILS_REQUIRED',
        'Travel package listings must include structured package details before submission'
      );
    }
    if (!pkg.itinerary || pkg.itinerary.length === 0) {
      throw new AppError(
        400,
        'PACKAGE_ITINERARY_REQUIRED',
        'Travel package listings must include at least one itinerary day before submission'
      );
    }
    if (pkg.packageType === 'FIXED_DEPARTURE' && (!pkg.departureSchedules || pkg.departureSchedules.length === 0)) {
      throw new AppError(
        400,
        'DEPARTURE_SCHEDULES_REQUIRED',
        'Fixed-departure packages require at least one departure schedule before submission'
      );
    }
  }

  const previousStatus = listing.status;
  listing.status = LISTING_STATUSES.PENDING_REVIEW;
  listing.moderationReason = '';
  listing.reviewHistory.push({
    action: 'SUBMITTED_FOR_REVIEW',
    fromStatus: previousStatus,
    toStatus: LISTING_STATUSES.PENDING_REVIEW,
    actorId: sellerId,
    actorRole,
    at: new Date(),
  });
  await listing.save();

  await recordAuditLog({
    actorId: sellerId,
    actorRole,
    action: AUDIT_ACTIONS.LISTING_SUBMITTED,
    entityType: AUDIT_ENTITY_TYPES.LISTING,
    entityId: String(listing._id),
    changedFields: ['status'],
    metadata: { fromStatus: previousStatus, toStatus: listing.status },
    requestId,
  });

  return serializeListingForSeller(listing);
}

export async function deleteOrArchiveSellerListing({
  listingId,
  sellerId,
  actorRole,
  requestId,
}) {
  const listing = await findOwnedListingOrThrow(listingId, sellerId);

  const hasRequestsOrInquiries =
    (await BookingRequest.exists({ listingId: listing._id })) ||
    (await Inquiry.exists({ listingId: listing._id }));
  const wasPublished =
    Boolean(listing.publishedAt) || listing.status === LISTING_STATUSES.PUBLISHED;

  if (wasPublished || hasRequestsOrInquiries) {
    if (listing.status !== LISTING_STATUSES.ARCHIVED) {
      const prev = listing.status;
      listing.status = LISTING_STATUSES.ARCHIVED;
      listing.reviewHistory.push({
        action: 'ARCHIVED_BY_SELLER',
        fromStatus: prev,
        toStatus: LISTING_STATUSES.ARCHIVED,
        actorId: sellerId,
        actorRole,
        at: new Date(),
      });
      await listing.save();

      await recordAuditLog({
        actorId: sellerId,
        actorRole,
        action: AUDIT_ACTIONS.LISTING_ARCHIVED,
        entityType: AUDIT_ENTITY_TYPES.LISTING,
        entityId: String(listing._id),
        changedFields: ['status'],
        metadata: { fromStatus: prev },
        requestId,
      });
    }
    return { outcome: 'archived', listing: serializeListingForSeller(listing) };
  }

  await MarketplaceListing.deleteOne({ _id: listing._id });

  await recordAuditLog({
    actorId: sellerId,
    actorRole,
    action: AUDIT_ACTIONS.LISTING_DELETED,
    entityType: AUDIT_ENTITY_TYPES.LISTING,
    entityId: String(listing._id),
    changedFields: ['deleted'],
    metadata: { slug: listing.slug },
    requestId,
  });

  return { outcome: 'deleted', listing: null };
}

// =========================================================================
// Seller Inquiries & Booking Request Responses
// =========================================================================

export async function listSellerInquiries({ sellerId, page = 1, limit = 20, status }) {
  const filter = { sellerId };
  if (status) filter.status = status;
  const skip = (page - 1) * limit;

  const [docs, total] = await Promise.all([
    Inquiry.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('customerId', 'name email')
      .populate('listingId', 'title slug category')
      .lean(),
    Inquiry.countDocuments(filter),
  ]);

  return {
    items: docs.map((i) => ({
      id: String(i._id),
      subject: i.subject,
      message: i.message,
      status: i.status,
      sellerResponse: i.sellerResponse || '',
      respondedAt: i.respondedAt,
      closedAt: i.closedAt,
      createdAt: i.createdAt,
      customer: i.customerId
        ? { id: String(i.customerId._id), name: i.customerId.name, email: i.customerId.email }
        : null,
      listing: i.listingId
        ? {
            id: String(i.listingId._id),
            title: i.listingId.title,
            slug: i.listingId.slug,
            category: i.listingId.category,
          }
        : null,
    })),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getSellerInquiryById({ inquiryId, sellerId }) {
  const doc = await Inquiry.findById(inquiryId)
    .populate('customerId', 'name email')
    .populate('listingId', 'title slug category')
    .lean();

  if (!doc) {
    throw new AppError(404, 'INQUIRY_NOT_FOUND', 'Inquiry not found');
  }
  if (String(doc.sellerId) !== String(sellerId)) {
    throw new AppError(403, 'INQUIRY_FORBIDDEN', 'You cannot access another seller\'s inquiries');
  }

  return {
    id: String(doc._id),
    subject: doc.subject,
    message: doc.message,
    status: doc.status,
    sellerResponse: doc.sellerResponse || '',
    respondedAt: doc.respondedAt,
    closedAt: doc.closedAt,
    createdAt: doc.createdAt,
    customer: doc.customerId
      ? { id: String(doc.customerId._id), name: doc.customerId.name, email: doc.customerId.email }
      : null,
    listing: doc.listingId
      ? { id: String(doc.listingId._id), title: doc.listingId.title, slug: doc.listingId.slug }
      : null,
  };
}

export async function respondToSellerInquiry({
  inquiryId,
  sellerId,
  actorRole,
  responseMessage,
  requestId,
}) {
  const doc = await Inquiry.findById(inquiryId);
  if (!doc) {
    throw new AppError(404, 'INQUIRY_NOT_FOUND', 'Inquiry not found');
  }
  if (String(doc.sellerId) !== String(sellerId)) {
    throw new AppError(403, 'INQUIRY_FORBIDDEN', 'You cannot respond to another seller\'s inquiry');
  }
  if (doc.status === INQUIRY_STATUSES.CLOSED) {
    throw new AppError(400, 'INQUIRY_CLOSED', 'Cannot respond to a closed inquiry');
  }

  doc.sellerResponse = responseMessage;
  doc.status = INQUIRY_STATUSES.RESPONDED;
  doc.respondedAt = new Date();
  await doc.save();

  await recordAuditLog({
    actorId: sellerId,
    actorRole,
    action: AUDIT_ACTIONS.INQUIRY_RESPONDED,
    entityType: AUDIT_ENTITY_TYPES.INQUIRY,
    entityId: String(doc._id),
    changedFields: ['status', 'sellerResponse'],
    requestId,
  });

  await createNotification({
    userId: doc.customerId,
    type: NOTIFICATION_TYPES.INQUIRY_RESPONDED,
    title: 'Provider responded to your inquiry',
    message: `A travel provider replied to your inquiry "${doc.subject}".`,
    entityType: 'INQUIRY',
    entityId: String(doc._id),
    linkRoute: '/customer/inquiries',
    dedupeKey: `inquiry_responded:${doc._id}:${doc.respondedAt.getTime()}`,
  });

  return getSellerInquiryById({ inquiryId: doc._id, sellerId });
}

export async function listSellerBookingRequests({ sellerId, page = 1, limit = 20, status }) {
  const filter = { sellerId };
  if (status) filter.status = status;
  const skip = (page - 1) * limit;

  const [docs, total] = await Promise.all([
    BookingRequest.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('customerId', 'name email')
      .populate('listingId', 'title slug category')
      .lean(),
    BookingRequest.countDocuments(filter),
  ]);

  return {
    items: docs.map((b) => ({
      id: String(b._id),
      requestedDate: b.requestedDate,
      requestedGroupSize: b.requestedGroupSize,
      customerMessage: b.customerMessage || '',
      priceSnapshot: b.priceSnapshot || null,
      currency: b.currency,
      status: b.status,
      sellerResponse: b.sellerResponse || '',
      rejectionReason: b.rejectionReason || '',
      respondedAt: b.respondedAt,
      cancelledAt: b.cancelledAt,
      createdAt: b.createdAt,
      customer: b.customerId
        ? { id: String(b.customerId._id), name: b.customerId.name, email: b.customerId.email }
        : null,
      listing: b.listingId
        ? { id: String(b.listingId._id), title: b.listingId.title, slug: b.listingId.slug }
        : null,
    })),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getSellerBookingRequestById({ requestIdParam, sellerId }) {
  const doc = await BookingRequest.findById(requestIdParam)
    .populate('customerId', 'name email')
    .populate('listingId', 'title slug category')
    .lean();

  if (!doc) {
    throw new AppError(404, 'BOOKING_REQUEST_NOT_FOUND', 'Booking request not found');
  }
  if (String(doc.sellerId) !== String(sellerId)) {
    throw new AppError(
      403,
      'BOOKING_REQUEST_FORBIDDEN',
      'You cannot access another seller\'s booking requests'
    );
  }

  return {
    id: String(doc._id),
    requestedDate: doc.requestedDate,
    requestedGroupSize: doc.requestedGroupSize,
    customerMessage: doc.customerMessage || '',
    priceSnapshot: doc.priceSnapshot || null,
    currency: doc.currency,
    status: doc.status,
    sellerResponse: doc.sellerResponse || '',
    rejectionReason: doc.rejectionReason || '',
    respondedAt: doc.respondedAt,
    cancelledAt: doc.cancelledAt,
    createdAt: doc.createdAt,
    customer: doc.customerId
      ? { id: String(doc.customerId._id), name: doc.customerId.name, email: doc.customerId.email }
      : null,
    listing: doc.listingId
      ? { id: String(doc.listingId._id), title: doc.listingId.title, slug: doc.listingId.slug }
      : null,
  };
}

export async function respondToBookingRequest({
  bookingRequestId,
  sellerId,
  actorRole,
  decision,
  responseMessage = '',
  rejectionReason = '',
  requestId,
}) {
  const doc = await BookingRequest.findById(bookingRequestId).populate('listingId', 'title');
  if (!doc) {
    throw new AppError(404, 'BOOKING_REQUEST_NOT_FOUND', 'Booking request not found');
  }
  if (String(doc.sellerId) !== String(sellerId)) {
    throw new AppError(
      403,
      'BOOKING_REQUEST_FORBIDDEN',
      'You cannot respond to another seller\'s booking request'
    );
  }
  if (doc.status !== BOOKING_REQUEST_STATUSES.PENDING) {
    throw new AppError(
      400,
      'INVALID_STATUS_TRANSITION',
      `Only PENDING booking requests can be accepted or rejected (current: ${doc.status})`
    );
  }

  const nextStatus =
    decision === 'ACCEPT'
      ? BOOKING_REQUEST_STATUSES.ACCEPTED
      : BOOKING_REQUEST_STATUSES.REJECTED;

  doc.status = nextStatus;
  doc.sellerResponse = responseMessage;
  doc.rejectionReason = nextStatus === BOOKING_REQUEST_STATUSES.REJECTED ? rejectionReason : '';
  doc.respondedAt = new Date();
  await doc.save();

  await recordAuditLog({
    actorId: sellerId,
    actorRole,
    action: AUDIT_ACTIONS.BOOKING_REQUEST_RESPONDED,
    entityType: AUDIT_ENTITY_TYPES.BOOKING_REQUEST,
    entityId: String(doc._id),
    changedFields: ['status', 'sellerResponse'],
    metadata: { decision: nextStatus },
    requestId,
  });

  const listingTitle = doc.listingId?.title || 'Travel listing';
  await createNotification({
    userId: doc.customerId,
    type:
      nextStatus === BOOKING_REQUEST_STATUSES.ACCEPTED
        ? NOTIFICATION_TYPES.BOOKING_REQUEST_ACCEPTED
        : NOTIFICATION_TYPES.BOOKING_REQUEST_REJECTED,
    title:
      nextStatus === BOOKING_REQUEST_STATUSES.ACCEPTED
        ? 'Booking request accepted by provider'
        : 'Booking request declined by provider',
    message:
      nextStatus === BOOKING_REQUEST_STATUSES.ACCEPTED
        ? `Your booking request for "${listingTitle}" was accepted. Note: this does not process payment or guarantee a confirmed reservation.`
        : `Your booking request for "${listingTitle}" was declined: ${rejectionReason}`,
    entityType: 'BOOKING_REQUEST',
    entityId: String(doc._id),
    linkRoute: '/customer/booking-requests',
    dedupeKey: `booking_request_${nextStatus.toLowerCase()}:${doc._id}`,
  });

  return getSellerBookingRequestById({ requestIdParam: doc._id, sellerId });
}

// =========================================================================
// Seller Dashboard & Real-Data Analytics (Zero Fabricated Metrics)
// =========================================================================

export async function getSellerDashboard(sellerId) {
  const profile = await getOrCreateSellerProfile(sellerId);

  const [
    totalListings,
    publishedListings,
    pendingReviewListings,
    rejectedListings,
    openInquiries,
    pendingBookingRequests,
    recentInquiries,
    recentRequests,
  ] = await Promise.all([
    MarketplaceListing.countDocuments({ sellerId }),
    MarketplaceListing.countDocuments({ sellerId, status: LISTING_STATUSES.PUBLISHED }),
    MarketplaceListing.countDocuments({ sellerId, status: LISTING_STATUSES.PENDING_REVIEW }),
    MarketplaceListing.countDocuments({ sellerId, status: LISTING_STATUSES.REJECTED }),
    Inquiry.countDocuments({ sellerId, status: INQUIRY_STATUSES.OPEN }),
    BookingRequest.countDocuments({ sellerId, status: BOOKING_REQUEST_STATUSES.PENDING }),
    Inquiry.find({ sellerId })
      .sort({ createdAt: -1 })
      .limit(3)
      .populate('listingId', 'title')
      .lean(),
    BookingRequest.find({ sellerId })
      .sort({ createdAt: -1 })
      .limit(3)
      .populate('listingId', 'title')
      .lean(),
  ]);

  return {
    verificationStatus: profile.verificationStatus,
    profileCompleted: Boolean(profile.profileCompleted),
    documentsCount: profile.submittedDocuments.length,
    rejectionReason: profile.rejectionReason || '',
    counts: {
      totalListings,
      publishedListings,
      pendingReviewListings,
      rejectedListings,
      openInquiries,
      pendingBookingRequests,
    },
    recentActivity: [
      ...recentInquiries.map((i) => ({
        kind: 'INQUIRY',
        id: String(i._id),
        title: i.subject,
        listingTitle: i.listingId?.title || '',
        status: i.status,
        createdAt: i.createdAt,
      })),
      ...recentRequests.map((b) => ({
        kind: 'BOOKING_REQUEST',
        id: String(b._id),
        title: `Request for ${b.requestedGroupSize} traveler(s)`,
        listingTitle: b.listingId?.title || '',
        status: b.status,
        createdAt: b.createdAt,
      })),
    ]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 6),
  };
}

export async function getSellerAnalytics(sellerId) {
  const sellerObjectId = new mongoose.Types.ObjectId(String(sellerId));
  const [listings, inquiryByStatus, bookingByStatus] = await Promise.all([
    MarketplaceListing.find({ sellerId: sellerObjectId })
      .select('title status viewCount category')
      .sort({ viewCount: -1 })
      .lean(),
    Inquiry.aggregate([
      { $match: { sellerId: sellerObjectId } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    BookingRequest.aggregate([
      { $match: { sellerId: sellerObjectId } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
  ]);

  const listingIds = listings.map((l) => l._id);
  const [inquiriesPerListing, bookingsPerListing] =
    listingIds.length > 0
      ? await Promise.all([
          Inquiry.aggregate([
            { $match: { listingId: { $in: listingIds } } },
            { $group: { _id: '$listingId', count: { $sum: 1 } } },
          ]),
          BookingRequest.aggregate([
            { $match: { listingId: { $in: listingIds } } },
            { $group: { _id: '$listingId', count: { $sum: 1 } } },
          ]),
        ])
      : [[], []];

  const inquiryMap = new Map(inquiriesPerListing.map((x) => [String(x._id), x.count]));
  const bookingMap = new Map(bookingsPerListing.map((x) => [String(x._id), x.count]));

  const listingPerformance = listings.map((l) => ({
    id: String(l._id),
    title: l.title,
    status: l.status,
    views: l.viewCount || 0,
    inquiries: inquiryMap.get(String(l._id)) || 0,
    bookingRequests: bookingMap.get(String(l._id)) || 0,
  }));

  return {
    hasData:
      listingPerformance.length > 0 &&
      listingPerformance.some((l) => l.views > 0 || l.inquiries > 0 || l.bookingRequests > 0),
    listingPerformance,
    inquiryStatusBreakdown: inquiryByStatus.map((row) => ({
      status: row._id,
      count: row.count,
    })),
    bookingStatusBreakdown: bookingByStatus.map((row) => ({
      status: row._id,
      count: row.count,
    })),
  };
}
