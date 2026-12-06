import { Router } from 'express';
import {
  authenticate,
  authorizeRoles,
  requireVerifiedSeller,
} from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validate.middleware.js';
import {
  handleSingleImageUpload,
  handleVerificationDocumentUpload,
} from '../../services/media.service.js';
import { USER_ROLES } from '../users/user.model.js';
import * as sellerController from './seller.controller.js';
import {
  createListingValidation,
  docIdParamValidation,
  respondBookingRequestValidation,
  respondInquiryValidation,
  sellerBookingsQueryValidation,
  sellerInquiriesQueryValidation,
  sellerListingsQueryValidation,
  sellerProfileUpdateValidation,
  updateListingValidation,
  verificationDocUploadValidation,
} from './seller.validation.js';

export function createSellerRouter() {
  const router = Router();

  // Every route requires authenticated SELLER role
  router.use(authenticate, authorizeRoles(USER_ROLES.SELLER));

  // Onboarding & Verification routes (permitted before verification approval)
  router.get('/profile', sellerController.getProfile);
  router.put(
    '/profile',
    validateRequest(sellerProfileUpdateValidation),
    sellerController.updateProfile
  );
  router.post(
    '/verification-documents',
    handleVerificationDocumentUpload,
    validateRequest(verificationDocUploadValidation),
    sellerController.uploadVerificationDoc
  );
  router.delete(
    '/verification-documents/:id',
    validateRequest(docIdParamValidation),
    sellerController.deleteVerificationDoc
  );
  router.get(
    '/verification-documents/:id/access',
    validateRequest(docIdParamValidation),
    sellerController.getVerificationDocAccess
  );
  router.get('/verification-status', sellerController.getVerificationStatus);
  router.get('/dashboard', sellerController.getDashboard);

  // Verified Seller Operations (strictly gated by requireVerifiedSeller)
  router.use(requireVerifiedSeller);

  router.post('/media/listings', handleSingleImageUpload, sellerController.uploadListingMedia);

  router.get(
    '/listings',
    validateRequest(sellerListingsQueryValidation),
    sellerController.getListings
  );
  router.post(
    '/listings',
    validateRequest(createListingValidation),
    sellerController.createListing
  );
  router.get(
    '/listings/:id',
    validateRequest(docIdParamValidation),
    sellerController.getListing
  );
  router.patch(
    '/listings/:id',
    validateRequest(updateListingValidation),
    sellerController.updateListing
  );
  router.delete(
    '/listings/:id',
    validateRequest(docIdParamValidation),
    sellerController.deleteListing
  );
  router.post(
    '/listings/:id/submit',
    validateRequest(docIdParamValidation),
    sellerController.submitListing
  );

  router.get(
    '/inquiries',
    validateRequest(sellerInquiriesQueryValidation),
    sellerController.getInquiries
  );
  router.get(
    '/inquiries/:id',
    validateRequest(docIdParamValidation),
    sellerController.getInquiry
  );
  router.post(
    '/inquiries/:id/respond',
    validateRequest(respondInquiryValidation),
    sellerController.respondInquiry
  );

  router.get(
    '/booking-requests',
    validateRequest(sellerBookingsQueryValidation),
    sellerController.getBookingRequests
  );
  router.get(
    '/booking-requests/:id',
    validateRequest(docIdParamValidation),
    sellerController.getBookingRequest
  );
  router.post(
    '/booking-requests/:id/respond',
    validateRequest(respondBookingRequestValidation),
    sellerController.respondBookingRequest
  );

  router.get('/analytics', sellerController.getAnalytics);

  return router;
}
