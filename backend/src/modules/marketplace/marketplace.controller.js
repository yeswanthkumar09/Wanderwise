import { asyncHandler } from '../../utils/asyncHandler.js';
import * as marketplaceService from './marketplace.service.js';

export const discoverListings = asyncHandler(async (req, res) => {
  const result = await marketplaceService.listPublicListings(req.query);
  res.status(200).json({
    success: true,
    message: 'Published marketplace listings retrieved.',
    data: { items: result.items, facets: result.facets },
    meta: result.meta,
  });
});

export const getListingBySlug = asyncHandler(async (req, res) => {
  const result = await marketplaceService.getPublicListingBySlug(req.params.slug);
  res.status(200).json({
    success: true,
    message: 'Marketplace listing retrieved.',
    data: result,
  });
});

export const getCategories = asyncHandler(async (_req, res) => {
  const categories = await marketplaceService.getMarketplaceCategories();
  res.status(200).json({
    success: true,
    message: 'Marketplace categories retrieved.',
    data: { categories },
  });
});

export const getSellerProfile = asyncHandler(async (req, res) => {
  const result = await marketplaceService.getPublicSellerProfile(req.params.sellerId);
  res.status(200).json({
    success: true,
    message: 'Verified provider profile retrieved.',
    data: result,
  });
});

export const createInquiry = asyncHandler(async (req, res) => {
  const inquiry = await marketplaceService.createCustomerInquiry({
    customerId: req.user.id,
    listingId: req.params.listingId,
    subject: req.body.subject,
    message: req.body.message,
  });

  res.status(201).json({
    success: true,
    message: 'Inquiry sent to travel provider.',
    data: { inquiry },
  });
});

export const getCustomerInquiries = asyncHandler(async (req, res) => {
  const result = await marketplaceService.listCustomerInquiries({
    customerId: req.user.id,
    ...req.query,
  });

  res.status(200).json({
    success: true,
    message: 'Customer inquiries retrieved.',
    data: { items: result.items },
    meta: result.meta,
  });
});

export const getCustomerInquiry = asyncHandler(async (req, res) => {
  const inquiry = await marketplaceService.getCustomerInquiryById({
    inquiryId: req.params.id,
    customerId: req.user.id,
  });

  res.status(200).json({
    success: true,
    message: 'Inquiry retrieved.',
    data: { inquiry },
  });
});

export const closeInquiry = asyncHandler(async (req, res) => {
  const inquiry = await marketplaceService.closeCustomerInquiry({
    inquiryId: req.params.id,
    customerId: req.user.id,
  });

  res.status(200).json({
    success: true,
    message: 'Inquiry closed.',
    data: { inquiry },
  });
});

export const createBookingRequest = asyncHandler(async (req, res) => {
  const bookingRequest = await marketplaceService.createCustomerBookingRequest({
    customerId: req.user.id,
    listingId: req.params.listingId,
    ...req.body,
  });

  res.status(201).json({
    success: true,
    message:
      'Booking request submitted to provider. Note: this request is not a confirmed reservation or payment.',
    data: { bookingRequest },
  });
});

export const getCustomerBookingRequests = asyncHandler(async (req, res) => {
  const result = await marketplaceService.listCustomerBookingRequests({
    customerId: req.user.id,
    ...req.query,
  });

  res.status(200).json({
    success: true,
    message: 'Booking requests retrieved.',
    data: { items: result.items },
    meta: result.meta,
  });
});

export const getCustomerBookingRequest = asyncHandler(async (req, res) => {
  const bookingRequest = await marketplaceService.getCustomerBookingRequestById({
    bookingRequestId: req.params.id,
    customerId: req.user.id,
  });

  res.status(200).json({
    success: true,
    message: 'Booking request retrieved.',
    data: { bookingRequest },
  });
});

export const cancelBookingRequest = asyncHandler(async (req, res) => {
  const bookingRequest = await marketplaceService.cancelCustomerBookingRequest({
    bookingRequestId: req.params.id,
    customerId: req.user.id,
  });

  res.status(200).json({
    success: true,
    message: 'Booking request cancelled.',
    data: { bookingRequest },
  });
});

export const createTripFromBookingRequest = asyncHandler(async (req, res) => {
  const data = await marketplaceService.createPersonalTripFromAcceptedBooking({
    bookingRequestId: req.params.id,
    customerId: req.user.id,
    userRole: req.user.role,
    requestId: req.requestId,
  });

  res.status(201).json({
    success: true,
    message: 'Personal trip created from accepted package booking request.',
    data,
  });
});
