import { uploadListingOrSellerImage } from '../../services/media.service.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import * as sellerService from './seller.service.js';

export const getProfile = asyncHandler(async (req, res) => {
  const profile = await sellerService.getSellerProfileForOwner(req.user.id);
  res.status(200).json({
    success: true,
    message: 'Seller profile retrieved.',
    data: { profile },
  });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const profile = await sellerService.upsertSellerProfile({
    userId: req.user.id,
    actorRole: req.user.role,
    payload: req.body,
    requestId: req.requestId,
  });

  res.status(200).json({
    success: true,
    message: 'Seller profile updated.',
    data: { profile },
  });
});

export const uploadVerificationDoc = asyncHandler(async (req, res) => {
  const profile = await sellerService.addVerificationDocument({
    userId: req.user.id,
    actorRole: req.user.role,
    file: req.file,
    documentType: req.body.documentType,
    notes: req.body.notes,
    requestId: req.requestId,
  });

  res.status(201).json({
    success: true,
    message: 'Verification document uploaded securely.',
    data: { profile },
  });
});

export const deleteVerificationDoc = asyncHandler(async (req, res) => {
  const profile = await sellerService.removeVerificationDocument({
    userId: req.user.id,
    actorRole: req.user.role,
    documentId: req.params.id,
    requestId: req.requestId,
  });

  res.status(200).json({
    success: true,
    message: 'Verification document removed.',
    data: { profile },
  });
});

export const getVerificationDocAccess = asyncHandler(async (req, res) => {
  const access = await sellerService.getSellerVerificationDocumentAccess({
    sellerUserId: req.user.id,
    documentId: req.params.id,
  });

  res.status(200).json({
    success: true,
    message: 'Authorized document access issued.',
    data: access,
  });
});

export const getVerificationStatus = asyncHandler(async (req, res) => {
  const status = await sellerService.getVerificationStatusSummary(req.user.id);
  res.status(200).json({
    success: true,
    message: 'Verification status retrieved.',
    data: status,
  });
});

export const uploadListingMedia = asyncHandler(async (req, res) => {
  const media = await uploadListingOrSellerImage({
    file: req.file,
    altLabel: req.body?.altText,
    metadata: {
      altText: req.body?.altText,
      caption: req.body?.caption,
      destinationId: req.body?.destinationId || undefined,
    },
    actorId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });

  res.status(201).json({
    success: true,
    message: 'Listing media uploaded.',
    data: { media },
  });
});

export const getListings = asyncHandler(async (req, res) => {
  const result = await sellerService.listSellerListings({
    sellerId: req.user.id,
    ...req.query,
  });
  res.status(200).json({
    success: true,
    message: 'Seller listings retrieved.',
    data: { items: result.items },
    meta: result.meta,
  });
});

export const createListing = asyncHandler(async (req, res) => {
  const listing = await sellerService.createSellerListing({
    sellerId: req.user.id,
    actorRole: req.user.role,
    payload: req.body,
    requestId: req.requestId,
  });

  res.status(201).json({
    success: true,
    message: 'Listing draft created.',
    data: { listing },
  });
});

export const getListing = asyncHandler(async (req, res) => {
  const listing = await sellerService.getSellerListing({
    listingId: req.params.id,
    sellerId: req.user.id,
  });

  res.status(200).json({
    success: true,
    message: 'Listing retrieved.',
    data: { listing },
  });
});

export const updateListing = asyncHandler(async (req, res) => {
  const listing = await sellerService.updateSellerListing({
    listingId: req.params.id,
    sellerId: req.user.id,
    actorRole: req.user.role,
    payload: req.body,
    requestId: req.requestId,
  });

  res.status(200).json({
    success: true,
    message: 'Listing updated.',
    data: { listing },
  });
});

export const deleteListing = asyncHandler(async (req, res) => {
  const result = await sellerService.deleteOrArchiveSellerListing({
    listingId: req.params.id,
    sellerId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });

  res.status(200).json({
    success: true,
    message:
      result.outcome === 'archived'
        ? 'Listing archived because it has publish or request history.'
        : 'Draft listing deleted.',
    data: result,
  });
});

export const submitListing = asyncHandler(async (req, res) => {
  const listing = await sellerService.submitListingForReview({
    listingId: req.params.id,
    sellerId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });

  res.status(200).json({
    success: true,
    message: 'Listing submitted for administrator moderation.',
    data: { listing },
  });
});

export const getInquiries = asyncHandler(async (req, res) => {
  const result = await sellerService.listSellerInquiries({
    sellerId: req.user.id,
    ...req.query,
  });

  res.status(200).json({
    success: true,
    message: 'Seller inquiries retrieved.',
    data: { items: result.items },
    meta: result.meta,
  });
});

export const getInquiry = asyncHandler(async (req, res) => {
  const inquiry = await sellerService.getSellerInquiryById({
    inquiryId: req.params.id,
    sellerId: req.user.id,
  });

  res.status(200).json({
    success: true,
    message: 'Inquiry retrieved.',
    data: { inquiry },
  });
});

export const respondInquiry = asyncHandler(async (req, res) => {
  const inquiry = await sellerService.respondToSellerInquiry({
    inquiryId: req.params.id,
    sellerId: req.user.id,
    actorRole: req.user.role,
    responseMessage: req.body.responseMessage,
    requestId: req.requestId,
  });

  res.status(200).json({
    success: true,
    message: 'Inquiry response sent.',
    data: { inquiry },
  });
});

export const getBookingRequests = asyncHandler(async (req, res) => {
  const result = await sellerService.listSellerBookingRequests({
    sellerId: req.user.id,
    ...req.query,
  });

  res.status(200).json({
    success: true,
    message: 'Booking requests retrieved.',
    data: { items: result.items },
    meta: result.meta,
  });
});

export const getBookingRequest = asyncHandler(async (req, res) => {
  const bookingRequest = await sellerService.getSellerBookingRequestById({
    requestIdParam: req.params.id,
    sellerId: req.user.id,
  });

  res.status(200).json({
    success: true,
    message: 'Booking request retrieved.',
    data: { bookingRequest },
  });
});

export const respondBookingRequest = asyncHandler(async (req, res) => {
  const bookingRequest = await sellerService.respondToBookingRequest({
    bookingRequestId: req.params.id,
    sellerId: req.user.id,
    actorRole: req.user.role,
    decision: req.body.decision,
    responseMessage: req.body.responseMessage,
    rejectionReason: req.body.rejectionReason,
    requestId: req.requestId,
  });

  res.status(200).json({
    success: true,
    message: `Booking request ${bookingRequest.status.toLowerCase()}.`,
    data: { bookingRequest },
  });
});

export const getDashboard = asyncHandler(async (req, res) => {
  const dashboard = await sellerService.getSellerDashboard(req.user.id);
  res.status(200).json({
    success: true,
    message: 'Seller dashboard retrieved.',
    data: dashboard,
  });
});

export const getAnalytics = asyncHandler(async (req, res) => {
  const analytics = await sellerService.getSellerAnalytics(req.user.id);
  res.status(200).json({
    success: true,
    message: 'Seller analytics retrieved.',
    data: analytics,
  });
});
