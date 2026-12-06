import { Router } from 'express';
import { authenticate, authorizeRoles } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validate.middleware.js';
import { USER_ROLES } from '../users/user.model.js';
import * as marketplaceController from './marketplace.controller.js';
import {
  createBookingRequestValidation,
  createInquiryValidation,
  customerBookingsQueryValidation,
  customerInquiriesQueryValidation,
  listingSlugParamValidation,
  publicListingsQueryValidation,
  recordIdParamValidation,
  sellerIdParamValidation,
} from './marketplace.validation.js';

export function createMarketplaceRouter() {
  const router = Router();

  // Public Marketplace Discovery
  router.get('/categories', marketplaceController.getCategories);
  router.get(
    '/sellers/:sellerId',
    validateRequest(sellerIdParamValidation),
    marketplaceController.getSellerProfile
  );
  router.get(
    '/listings',
    validateRequest(publicListingsQueryValidation),
    marketplaceController.discoverListings
  );
  router.get(
    '/listings/:slug',
    validateRequest(listingSlugParamValidation),
    marketplaceController.getListingBySlug
  );

  // Customer Inquiry & Booking Request Creation
  router.post(
    '/listings/:listingId/inquiries',
    authenticate,
    authorizeRoles(USER_ROLES.CUSTOMER),
    validateRequest(createInquiryValidation),
    marketplaceController.createInquiry
  );
  router.post(
    '/listings/:listingId/booking-requests',
    authenticate,
    authorizeRoles(USER_ROLES.CUSTOMER),
    validateRequest(createBookingRequestValidation),
    marketplaceController.createBookingRequest
  );

  return router;
}

export function createCustomerMarketplaceRouter() {
  const router = Router();
  router.use(authenticate, authorizeRoles(USER_ROLES.CUSTOMER));

  router.get(
    '/inquiries',
    validateRequest(customerInquiriesQueryValidation),
    marketplaceController.getCustomerInquiries
  );
  router.get(
    '/inquiries/:id',
    validateRequest(recordIdParamValidation),
    marketplaceController.getCustomerInquiry
  );
  router.post(
    '/inquiries/:id/close',
    validateRequest(recordIdParamValidation),
    marketplaceController.closeInquiry
  );

  router.get(
    '/booking-requests',
    validateRequest(customerBookingsQueryValidation),
    marketplaceController.getCustomerBookingRequests
  );
  router.get(
    '/booking-requests/:id',
    validateRequest(recordIdParamValidation),
    marketplaceController.getCustomerBookingRequest
  );
  router.post(
    '/booking-requests/:id/cancel',
    validateRequest(recordIdParamValidation),
    marketplaceController.cancelBookingRequest
  );
  router.post(
    '/booking-requests/:id/create-trip',
    validateRequest(recordIdParamValidation),
    marketplaceController.createTripFromBookingRequest
  );

  return router;
}
