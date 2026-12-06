import { runWithOptionalTransaction } from '../../database/connection.js';
import {
  assertPublishableMediaItems,
  buildAuthorizedPrivateDocAccess,
} from '../../services/media.service.js';
import { AppError } from '../../utils/AppError.js';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES, AuditLog } from '../audit/auditLog.model.js';
import { queryAuditLogs, recordAuditLog } from '../audit/audit.service.js';
import { REVOCATION_REASONS, RefreshSession } from '../auth/refreshSession.model.js';
import { DESTINATION_STATUSES, Destination } from '../destinations/destination.model.js';
import { LISTING_STATUSES, MarketplaceListing } from '../marketplace/marketplaceListing.model.js';
import { NOTIFICATION_TYPES } from '../notifications/notification.model.js';
import { createNotification } from '../notifications/notification.service.js';
import { SellerProfile } from '../sellers/sellerProfile.model.js';
import { serializeListingForSeller, serializeSellerProfileForOwner } from '../sellers/seller.service.js';
import {
  SELLER_APPLICATION_STATUSES,
  USER_ROLES,
  USER_STATUSES,
  User,
} from '../users/user.model.js';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serializeSellerVerification(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    status: user.status,
    emailVerified: user.emailVerified,
    sellerApplicationStatus: user.sellerApplicationStatus,
    sellerRejectionReason: user.sellerRejectionReason || '',
    sellerVerificationHistory: (user.sellerVerificationHistory || []).map((entry) => ({
      decision: entry.decision,
      reason: entry.reason || '',
      reviewedBy: entry.reviewedBy ? String(entry.reviewedBy) : null,
      reviewedAt: entry.reviewedAt,
    })),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

/**
 * Returns real database governance counts (never fabricated metrics).
 */
export async function getAdminOverview() {
  const [
    totalDestinations,
    publishedDestinations,
    pendingReviewDestinations,
    draftDestinations,
    archivedDestinations,
    totalUsers,
    suspendedUsers,
    pendingSellerVerifications,
    totalListings,
    publishedListings,
    pendingReviewListings,
    recentAudit,
  ] = await Promise.all([
    Destination.countDocuments({}),
    Destination.countDocuments({ status: DESTINATION_STATUSES.PUBLISHED }),
    Destination.countDocuments({ status: DESTINATION_STATUSES.PENDING_REVIEW }),
    Destination.countDocuments({ status: DESTINATION_STATUSES.DRAFT }),
    Destination.countDocuments({ status: DESTINATION_STATUSES.ARCHIVED }),
    User.countDocuments({}),
    User.countDocuments({ status: USER_STATUSES.SUSPENDED }),
    User.countDocuments({
      role: USER_ROLES.SELLER,
      sellerApplicationStatus: SELLER_APPLICATION_STATUSES.PENDING_VERIFICATION,
    }),
    MarketplaceListing.countDocuments({}),
    MarketplaceListing.countDocuments({ status: LISTING_STATUSES.PUBLISHED }),
    MarketplaceListing.countDocuments({ status: LISTING_STATUSES.PENDING_REVIEW }),
    queryAuditLogs({ page: 1, limit: 5 }),
  ]);

  return {
    destinations: {
      total: totalDestinations,
      published: publishedDestinations,
      pendingReview: pendingReviewDestinations,
      draft: draftDestinations,
      archived: archivedDestinations,
    },
    users: {
      total: totalUsers,
      suspended: suspendedUsers,
    },
    sellers: {
      pendingVerification: pendingSellerVerifications,
    },
    listings: {
      total: totalListings,
      published: publishedListings,
      pendingReview: pendingReviewListings,
    },
    auditLogsCount: await AuditLog.countDocuments({}),
    recentAuditLogs: recentAudit.items,
  };
}

// =========================================================================
// User Management
// =========================================================================

export async function listUsers({ page = 1, limit = 20, q, role, status }) {
  const filter = {};
  if (role) filter.role = role;
  if (status) filter.status = status;
  if (q) {
    const safePattern = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ name: safePattern }, { normalizedEmail: safePattern }];
  }

  const skip = (page - 1) * limit;
  const [docs, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);

  return {
    items: docs.map((u) => u.toSafeProfile()),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getUserDetailById(id) {
  const user = await User.findById(id);
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User account not found');
  }
  return user.toSafeProfile();
}

export async function updateUserAccountStatus({
  targetUserId,
  status,
  reason = '',
  actorId,
  actorRole,
  requestId,
}) {
  const user = await User.findById(targetUserId);
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User account not found');
  }

  if (String(user._id) === String(actorId) && status !== USER_STATUSES.ACTIVE) {
    throw new AppError(
      400,
      'SELF_STATUS_CHANGE_FORBIDDEN',
      'Administrators cannot suspend or disable their own account'
    );
  }

  // Protect against removing the sole remaining active ADMIN
  if (
    user.role === USER_ROLES.ADMIN &&
    user.status === USER_STATUSES.ACTIVE &&
    status !== USER_STATUSES.ACTIVE
  ) {
    const activeAdminCount = await User.countDocuments({
      role: USER_ROLES.ADMIN,
      status: USER_STATUSES.ACTIVE,
    });
    if (activeAdminCount <= 1) {
      throw new AppError(
        409,
        'LAST_ADMIN_PROTECTION',
        'Cannot suspend or disable the only active administrator account'
      );
    }
  }

  const previousStatus = user.status;
  if (previousStatus === status) {
    return user.toSafeProfile();
  }

  user.status = status;
  await user.save();

  if (status !== USER_STATUSES.ACTIVE) {
    await RefreshSession.updateMany(
      { userId: user._id, revokedAt: null },
      {
        $set: {
          revokedAt: new Date(),
          revokedReason: REVOCATION_REASONS.ADMIN_ACTION,
        },
      }
    );
  }

  const action =
    status === USER_STATUSES.SUSPENDED
      ? AUDIT_ACTIONS.USER_SUSPENDED
      : status === USER_STATUSES.DISABLED
        ? AUDIT_ACTIONS.USER_DISABLED
        : AUDIT_ACTIONS.USER_REACTIVATED;

  await recordAuditLog({
    actorId,
    actorRole,
    action,
    entityType: AUDIT_ENTITY_TYPES.USER,
    entityId: String(user._id),
    changedFields: ['status'],
    metadata: {
      previousStatus,
      nextStatus: status,
      ...(reason ? { reason } : {}),
    },
    requestId,
  });

  return user.toSafeProfile();
}

// =========================================================================
// Seller Verification Management
// =========================================================================

export async function listSellerVerifications({ page = 1, limit = 20, status, q }) {
  const filter = { role: USER_ROLES.SELLER };
  if (status) {
    filter.sellerApplicationStatus = status;
  }
  if (q) {
    const safePattern = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ name: safePattern }, { normalizedEmail: safePattern }];
  }

  const skip = (page - 1) * limit;
  const [docs, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);

  return {
    items: docs.map(serializeSellerVerification),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getSellerVerificationById(id) {
  const seller = await User.findOne({ _id: id, role: USER_ROLES.SELLER });
  if (!seller) {
    throw new AppError(404, 'SELLER_NOT_FOUND', 'Seller account not found');
  }
  const profile = await SellerProfile.findOne({ userId: id });
  return {
    ...serializeSellerVerification(seller),
    profile: profile ? serializeSellerProfileForOwner(profile) : null,
  };
}

export async function getSellerDocumentForAdmin({ sellerId, docId }) {
  const profile = await SellerProfile.findOne({ userId: sellerId });
  if (!profile) {
    throw new AppError(404, 'SELLER_PROFILE_NOT_FOUND', 'Seller profile not found');
  }
  const doc = profile.submittedDocuments.id(docId);
  if (!doc) {
    throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Verification document not found');
  }
  return buildAuthorizedPrivateDocAccess(doc);
}

export async function approveSellerVerification({
  sellerId,
  actorId,
  actorRole,
  requestId,
}) {
  const seller = await User.findOne({ _id: sellerId, role: USER_ROLES.SELLER });
  if (!seller) {
    throw new AppError(404, 'SELLER_NOT_FOUND', 'Seller account not found');
  }

  if (seller.status !== USER_STATUSES.ACTIVE) {
    throw new AppError(
      400,
      'SELLER_INACTIVE',
      'Cannot approve a suspended or disabled seller account'
    );
  }

  const now = new Date();
  seller.sellerApplicationStatus = SELLER_APPLICATION_STATUSES.VERIFIED;
  seller.sellerRejectionReason = '';
  seller.sellerVerificationHistory.push({
    decision: SELLER_APPLICATION_STATUSES.VERIFIED,
    reason: 'Approved by administrator',
    reviewedBy: actorId,
    reviewedAt: now,
  });

  await runWithOptionalTransaction(async (session) => {
    await seller.save(session ? { session } : undefined);
    await SellerProfile.findOneAndUpdate(
      { userId: seller._id },
      {
        $set: {
          verificationStatus: SELLER_APPLICATION_STATUSES.VERIFIED,
          reviewedAt: now,
          reviewerId: actorId,
          rejectionReason: '',
        },
      },
      { ...(session ? { session } : {}) }
    );
  });

  await recordAuditLog({
    actorId,
    actorRole,
    action: AUDIT_ACTIONS.SELLER_APPROVED,
    entityType: AUDIT_ENTITY_TYPES.SELLER,
    entityId: String(seller._id),
    changedFields: ['sellerApplicationStatus'],
    metadata: { sellerApplicationStatus: seller.sellerApplicationStatus },
    requestId,
  });

  await createNotification({
    userId: seller._id,
    type: NOTIFICATION_TYPES.SELLER_VERIFICATION_APPROVED,
    title: 'Provider verification approved',
    message:
      'Your travel service provider account is now verified. You can create and submit marketplace listings for moderation.',
    entityType: 'SELLER',
    entityId: String(seller._id),
    linkRoute: '/seller/listings/new',
    dedupeKey: `seller_approved:${seller._id}:${now.getTime()}`,
  });

  return serializeSellerVerification(seller);
}

export async function rejectSellerVerification({
  sellerId,
  reason,
  actorId,
  actorRole,
  requestId,
}) {
  const seller = await User.findOne({ _id: sellerId, role: USER_ROLES.SELLER });
  if (!seller) {
    throw new AppError(404, 'SELLER_NOT_FOUND', 'Seller account not found');
  }

  const now = new Date();
  seller.sellerApplicationStatus = SELLER_APPLICATION_STATUSES.REJECTED;
  seller.sellerRejectionReason = reason;
  seller.sellerVerificationHistory.push({
    decision: SELLER_APPLICATION_STATUSES.REJECTED,
    reason,
    reviewedBy: actorId,
    reviewedAt: now,
  });

  await runWithOptionalTransaction(async (session) => {
    await seller.save(session ? { session } : undefined);
    await SellerProfile.findOneAndUpdate(
      { userId: seller._id },
      {
        $set: {
          verificationStatus: SELLER_APPLICATION_STATUSES.REJECTED,
          reviewedAt: now,
          reviewerId: actorId,
          rejectionReason: reason,
        },
      },
      { ...(session ? { session } : {}) }
    );
  });

  await recordAuditLog({
    actorId,
    actorRole,
    action: AUDIT_ACTIONS.SELLER_REJECTED,
    entityType: AUDIT_ENTITY_TYPES.SELLER,
    entityId: String(seller._id),
    changedFields: ['sellerApplicationStatus', 'sellerRejectionReason'],
    metadata: { sellerApplicationStatus: seller.sellerApplicationStatus, reason },
    requestId,
  });

  await createNotification({
    userId: seller._id,
    type: NOTIFICATION_TYPES.SELLER_VERIFICATION_REJECTED,
    title: 'Provider verification requires updates',
    message: `Your seller verification submission was rejected: ${reason}`,
    entityType: 'SELLER',
    entityId: String(seller._id),
    linkRoute: '/seller/profile',
    dedupeKey: `seller_rejected:${seller._id}:${now.getTime()}`,
  });

  return serializeSellerVerification(seller);
}

// =========================================================================
// Marketplace Listing Moderation
// =========================================================================

export async function listAdminListings({ page = 1, limit = 20, status, category, sellerId, q }) {
  const filter = {};
  if (status) filter.status = status;
  if (category) filter.category = category;
  if (sellerId) filter.sellerId = sellerId;
  if (q) {
    const safePattern = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ title: safePattern }, { slug: safePattern }, { 'serviceLocation.city': safePattern }];
  }

  const skip = (page - 1) * limit;
  const [docs, total] = await Promise.all([
    MarketplaceListing.find(filter)
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('sellerId', 'name email sellerApplicationStatus')
      .lean(),
    MarketplaceListing.countDocuments(filter),
  ]);

  return {
    items: docs.map((d) => ({
      ...serializeListingForSeller(d),
      seller: d.sellerId
        ? {
            id: String(d.sellerId._id),
            name: d.sellerId.name,
            email: d.sellerId.email,
            sellerApplicationStatus: d.sellerId.sellerApplicationStatus,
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

export async function getAdminListingById(id) {
  const doc = await MarketplaceListing.findById(id)
    .populate('sellerId', 'name email sellerApplicationStatus')
    .lean();
  if (!doc) {
    throw new AppError(404, 'LISTING_NOT_FOUND', 'Listing not found');
  }
  return {
    ...serializeListingForSeller(doc),
    seller: doc.sellerId
      ? {
          id: String(doc.sellerId._id),
          name: doc.sellerId.name,
          email: doc.sellerId.email,
          sellerApplicationStatus: doc.sellerId.sellerApplicationStatus,
        }
      : null,
  };
}

export async function moderateListing({
  listingId,
  targetStatus,
  reason = '',
  actorId,
  actorRole,
  requestId,
}) {
  const listing = await MarketplaceListing.findById(listingId);
  if (!listing) {
    throw new AppError(404, 'LISTING_NOT_FOUND', 'Listing not found');
  }

  const prevStatus = listing.status;
  const allowedFrom = {
    [LISTING_STATUSES.PUBLISHED]: [
      LISTING_STATUSES.PENDING_REVIEW,
      LISTING_STATUSES.REJECTED,
      LISTING_STATUSES.SUSPENDED,
    ],
    [LISTING_STATUSES.REJECTED]: [LISTING_STATUSES.PENDING_REVIEW],
    [LISTING_STATUSES.SUSPENDED]: [LISTING_STATUSES.PUBLISHED],
    [LISTING_STATUSES.ARCHIVED]: [
      LISTING_STATUSES.DRAFT,
      LISTING_STATUSES.PENDING_REVIEW,
      LISTING_STATUSES.PUBLISHED,
      LISTING_STATUSES.REJECTED,
      LISTING_STATUSES.SUSPENDED,
    ],
  };

  if (!(allowedFrom[targetStatus] || []).includes(prevStatus)) {
    throw new AppError(
      400,
      'INVALID_STATUS_TRANSITION',
      `Cannot transition listing from ${prevStatus} to ${targetStatus}`
    );
  }

  // Reinstating or approving requires seller to still be VERIFIED
  if (targetStatus === LISTING_STATUSES.PUBLISHED) {
    const seller = await User.findById(listing.sellerId).select('sellerApplicationStatus status');
    if (
      !seller ||
      seller.status !== USER_STATUSES.ACTIVE ||
      seller.sellerApplicationStatus !== SELLER_APPLICATION_STATUSES.VERIFIED
    ) {
      throw new AppError(
        400,
        'SELLER_NOT_VERIFIED',
        'Cannot publish listing because seller is not currently active and verified'
      );
    }

    const mediaRefs = [
      listing.coverImage,
      ...(listing.gallery || []),
      ...(listing.packageDetails?.accommodationImages || []),
      ...(listing.packageDetails?.activityImages || []),
      ...((listing.packageDetails?.itinerary || []).flatMap((d) => d.images || [])),
    ];
    await assertPublishableMediaItems(mediaRefs, `listing "${listing.title}"`);
  }

  const now = new Date();
  const actionLabel =
    targetStatus === LISTING_STATUSES.PUBLISHED && prevStatus === LISTING_STATUSES.SUSPENDED
      ? 'REINSTATED'
      : targetStatus === LISTING_STATUSES.PUBLISHED
        ? 'APPROVED'
        : targetStatus;

  listing.status = targetStatus;
  listing.moderationReason = reason;
  listing.moderatedBy = actorId;
  listing.moderatedAt = now;
  if (targetStatus === LISTING_STATUSES.PUBLISHED && !listing.publishedAt) {
    listing.publishedAt = now;
  }
  listing.reviewHistory.push({
    action: actionLabel,
    fromStatus: prevStatus,
    toStatus: targetStatus,
    reason,
    actorId,
    actorRole,
    at: now,
  });
  await listing.save();

  const auditActionMap = {
    APPROVED: AUDIT_ACTIONS.LISTING_APPROVED,
    REINSTATED: AUDIT_ACTIONS.LISTING_REINSTATED,
    REJECTED: AUDIT_ACTIONS.LISTING_REJECTED,
    SUSPENDED: AUDIT_ACTIONS.LISTING_SUSPENDED,
    ARCHIVED: AUDIT_ACTIONS.LISTING_ARCHIVED,
  };

  await recordAuditLog({
    actorId,
    actorRole,
    action: auditActionMap[actionLabel] || AUDIT_ACTIONS.LISTING_UPDATED,
    entityType: AUDIT_ENTITY_TYPES.LISTING,
    entityId: String(listing._id),
    changedFields: ['status', 'moderationReason'],
    metadata: { fromStatus: prevStatus, toStatus: targetStatus, ...(reason ? { reason } : {}) },
    requestId,
  });

  if (targetStatus === LISTING_STATUSES.PUBLISHED) {
    await createNotification({
      userId: listing.sellerId,
      type: NOTIFICATION_TYPES.LISTING_APPROVED,
      title: 'Listing approved and published',
      message: `Your listing "${listing.title}" passed moderation and is now live in the marketplace.`,
      entityType: 'LISTING',
      entityId: String(listing._id),
      linkRoute: '/seller/listings',
      dedupeKey: `listing_approved:${listing._id}:${now.getTime()}`,
    });
  } else if (targetStatus === LISTING_STATUSES.REJECTED) {
    await createNotification({
      userId: listing.sellerId,
      type: NOTIFICATION_TYPES.LISTING_REJECTED,
      title: 'Listing rejected during moderation',
      message: `Your listing "${listing.title}" requires changes: ${reason}`,
      entityType: 'LISTING',
      entityId: String(listing._id),
      linkRoute: `/seller/listings/${listing._id}/edit`,
      dedupeKey: `listing_rejected:${listing._id}:${now.getTime()}`,
    });
  } else if (targetStatus === LISTING_STATUSES.SUSPENDED) {
    await createNotification({
      userId: listing.sellerId,
      type: NOTIFICATION_TYPES.LISTING_SUSPENDED,
      title: 'Listing suspended by administrator',
      message: `Your listing "${listing.title}" has been suspended: ${reason}`,
      entityType: 'LISTING',
      entityId: String(listing._id),
      linkRoute: '/seller/listings',
      dedupeKey: `listing_suspended:${listing._id}:${now.getTime()}`,
    });
  }

  return getAdminListingById(listing._id);
}
