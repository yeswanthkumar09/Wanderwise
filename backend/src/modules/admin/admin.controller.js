import { asyncHandler } from '../../utils/asyncHandler.js';
import { queryAuditLogs } from '../audit/audit.service.js';
import * as destinationService from '../destinations/destination.service.js';
import * as mediaService from '../../services/media.service.js';
import { LISTING_STATUSES } from '../marketplace/marketplaceListing.model.js';
import * as adminService from './admin.service.js';

export const getOverview = asyncHandler(async (_req, res) => {
  const overview = await adminService.getAdminOverview();
  res.status(200).json({
    success: true,
    message: 'Administrator overview retrieved.',
    data: overview,
  });
});

// Destinations Governance
export const listDestinations = asyncHandler(async (req, res) => {
  const result = await destinationService.listAdminDestinations(req.query);
  res.status(200).json({
    success: true,
    message: 'Admin destinations retrieved.',
    data: { items: result.items },
    meta: result.meta,
  });
});

export const getDestination = asyncHandler(async (req, res) => {
  const destination = await destinationService.getAdminDestinationById(req.params.id);
  res.status(200).json({
    success: true,
    message: 'Destination record retrieved.',
    data: { destination },
  });
});

export const createDestination = asyncHandler(async (req, res) => {
  const destination = await destinationService.createDestination({
    payload: req.body,
    actorId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });

  res.status(201).json({
    success: true,
    message: 'Destination created.',
    data: { destination },
  });
});

export const updateDestination = asyncHandler(async (req, res) => {
  const destination = await destinationService.updateDestination({
    id: req.params.id,
    payload: req.body,
    actorId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });

  res.status(200).json({
    success: true,
    message: 'Destination updated.',
    data: { destination },
  });
});

export const publishDestination = asyncHandler(async (req, res) => {
  const destination = await destinationService.publishDestination({
    id: req.params.id,
    actorId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });

  res.status(200).json({
    success: true,
    message: 'Destination published.',
    data: { destination },
  });
});

export const rejectDestination = asyncHandler(async (req, res) => {
  const destination = await destinationService.rejectDestination({
    id: req.params.id,
    reason: req.body.reason,
    actorId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });

  res.status(200).json({
    success: true,
    message: 'Destination rejected.',
    data: { destination },
  });
});

export const archiveDestination = asyncHandler(async (req, res) => {
  const destination = await destinationService.archiveDestination({
    id: req.params.id,
    actorId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });

  res.status(200).json({
    success: true,
    message: 'Destination archived.',
    data: { destination },
  });
});

export const deleteDestination = asyncHandler(async (req, res) => {
  const result = await destinationService.deleteOrArchiveDestination({
    id: req.params.id,
    actorId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });

  res.status(200).json({
    success: true,
    message:
      result.outcome === 'archived'
        ? 'Destination archived because it was previously published or referenced.'
        : 'Draft destination permanently deleted.',
    data: result,
  });
});

// Media Upload / Moderation / Delete
export const listMediaAssets = asyncHandler(async (req, res) => {
  const result = await mediaService.listAdminMediaAssets(req.query);
  res.status(200).json({
    success: true,
    message: 'Media assets retrieved.',
    data: { items: result.items },
    meta: result.meta,
  });
});

export const moderateMediaAsset = asyncHandler(async (req, res) => {
  const media = await mediaService.moderateMediaAsset({
    assetId: req.params.id,
    payload: req.body,
    actorId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });

  res.status(200).json({
    success: true,
    message: 'Media asset moderation updated.',
    data: { media },
  });
});

export const uploadDestinationImage = asyncHandler(async (req, res) => {
  const media = await mediaService.uploadDestinationImage({
    file: req.file,
    altLabel: req.body?.altText,
    metadata: {
      altText: req.body?.altText,
      caption: req.body?.caption,
      sourceType: req.body?.sourceType,
      sourceUrl: req.body?.sourceUrl,
      attribution: req.body?.attribution,
      license: req.body?.license,
      destinationId: req.body?.destinationId || undefined,
      attractionId: req.body?.attractionId || undefined,
    },
    actorId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });

  res.status(201).json({
    success: true,
    message: 'Image uploaded successfully.',
    data: { media },
  });
});

export const deleteDestinationMedia = asyncHandler(async (req, res) => {
  await mediaService.deleteUnusedDestinationMedia({
    publicId: req.body.publicId,
    actorId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });

  res.status(200).json({
    success: true,
    message: 'Unused media asset deleted.',
  });
});

// User Management
export const listUsers = asyncHandler(async (req, res) => {
  const result = await adminService.listUsers(req.query);
  res.status(200).json({
    success: true,
    message: 'Users retrieved.',
    data: { items: result.items },
    meta: result.meta,
  });
});

export const getUser = asyncHandler(async (req, res) => {
  const user = await adminService.getUserDetailById(req.params.id);
  res.status(200).json({
    success: true,
    message: 'User retrieved.',
    data: { user },
  });
});

export const updateUserStatus = asyncHandler(async (req, res) => {
  const user = await adminService.updateUserAccountStatus({
    targetUserId: req.params.id,
    status: req.body.status,
    reason: req.body.reason,
    actorId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });

  res.status(200).json({
    success: true,
    message: `User account status updated to ${user.status}.`,
    data: { user },
  });
});

// Seller Verifications
export const listSellerVerifications = asyncHandler(async (req, res) => {
  const result = await adminService.listSellerVerifications(req.query);
  res.status(200).json({
    success: true,
    message: 'Seller verification records retrieved.',
    data: { items: result.items },
    meta: result.meta,
  });
});

export const getSellerVerification = asyncHandler(async (req, res) => {
  const seller = await adminService.getSellerVerificationById(req.params.id);
  res.status(200).json({
    success: true,
    message: 'Seller verification details retrieved.',
    data: { seller },
  });
});

export const getSellerDocumentAccess = asyncHandler(async (req, res) => {
  const access = await adminService.getSellerDocumentForAdmin({
    sellerId: req.params.id,
    docId: req.params.docId,
  });
  res.status(200).json({
    success: true,
    message: 'Authorized verification document access granted.',
    data: access,
  });
});

// Listing Moderation
export const listListings = asyncHandler(async (req, res) => {
  const result = await adminService.listAdminListings(req.query);
  res.status(200).json({
    success: true,
    message: 'Marketplace listings retrieved for moderation.',
    data: { items: result.items },
    meta: result.meta,
  });
});

export const getListing = asyncHandler(async (req, res) => {
  const listing = await adminService.getAdminListingById(req.params.id);
  res.status(200).json({
    success: true,
    message: 'Listing details retrieved.',
    data: { listing },
  });
});

export const approveListing = asyncHandler(async (req, res) => {
  const listing = await adminService.moderateListing({
    listingId: req.params.id,
    targetStatus: LISTING_STATUSES.PUBLISHED,
    actorId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });
  res.status(200).json({
    success: true,
    message: 'Listing approved and published.',
    data: { listing },
  });
});

export const rejectListing = asyncHandler(async (req, res) => {
  const listing = await adminService.moderateListing({
    listingId: req.params.id,
    targetStatus: LISTING_STATUSES.REJECTED,
    reason: req.body.reason,
    actorId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });
  res.status(200).json({
    success: true,
    message: 'Listing rejected with feedback.',
    data: { listing },
  });
});

export const suspendListing = asyncHandler(async (req, res) => {
  const listing = await adminService.moderateListing({
    listingId: req.params.id,
    targetStatus: LISTING_STATUSES.SUSPENDED,
    reason: req.body.reason,
    actorId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });
  res.status(200).json({
    success: true,
    message: 'Listing suspended.',
    data: { listing },
  });
});

export const reinstateListing = asyncHandler(async (req, res) => {
  const listing = await adminService.moderateListing({
    listingId: req.params.id,
    targetStatus: LISTING_STATUSES.PUBLISHED,
    reason: 'Reinstated by administrator',
    actorId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });
  res.status(200).json({
    success: true,
    message: 'Listing reinstated and published.',
    data: { listing },
  });
});

export const archiveListing = asyncHandler(async (req, res) => {
  const listing = await adminService.moderateListing({
    listingId: req.params.id,
    targetStatus: LISTING_STATUSES.ARCHIVED,
    reason: 'Archived by administrator',
    actorId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });
  res.status(200).json({
    success: true,
    message: 'Listing archived.',
    data: { listing },
  });
});

export const approveSeller = asyncHandler(async (req, res) => {
  const seller = await adminService.approveSellerVerification({
    sellerId: req.params.id,
    actorId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });

  res.status(200).json({
    success: true,
    message: 'Seller account approved.',
    data: { seller },
  });
});

export const rejectSeller = asyncHandler(async (req, res) => {
  const seller = await adminService.rejectSellerVerification({
    sellerId: req.params.id,
    reason: req.body.reason,
    actorId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });

  res.status(200).json({
    success: true,
    message: 'Seller verification rejected.',
    data: { seller },
  });
});

// Audit Logs
export const getAuditLogs = asyncHandler(async (req, res) => {
  const result = await queryAuditLogs(req.query);
  res.status(200).json({
    success: true,
    message: 'Audit logs retrieved.',
    data: { items: result.items },
    meta: result.meta,
  });
});
