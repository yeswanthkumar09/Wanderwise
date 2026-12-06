import { Router } from 'express';
import { authenticate, authorizeRoles } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validate.middleware.js';
import { handleSingleImageUpload } from '../../services/media.service.js';
import {
  createDestinationValidation,
  destinationIdParamValidation,
  rejectDestinationValidation,
  updateDestinationValidation,
} from '../destinations/destination.validation.js';
import { USER_ROLES } from '../users/user.model.js';
import * as adminController from './admin.controller.js';
import {
  adminDestinationsQueryValidation,
  adminListingReasonValidation,
  adminListingsQueryValidation,
  adminMediaQueryValidation,
  adminModerateMediaValidation,
  adminSellerDocParamValidation,
  adminUserIdParamValidation,
  adminUsersQueryValidation,
  auditLogsQueryValidation,
  deleteMediaValidation,
  rejectSellerValidation,
  sellerVerificationsQueryValidation,
  updateUserStatusValidation,
} from './admin.validation.js';

export function createAdminRouter() {
  const router = Router();

  // Strict server-side ADMIN enforcement for every route
  router.use(authenticate, authorizeRoles(USER_ROLES.ADMIN));

  router.get('/overview', adminController.getOverview);

  // Destination Governance
  router.get(
    '/destinations',
    validateRequest(adminDestinationsQueryValidation),
    adminController.listDestinations
  );
  router.post(
    '/destinations',
    validateRequest(createDestinationValidation),
    adminController.createDestination
  );
  router.get(
    '/destinations/:id',
    validateRequest(destinationIdParamValidation),
    adminController.getDestination
  );
  router.patch(
    '/destinations/:id',
    validateRequest(updateDestinationValidation),
    adminController.updateDestination
  );
  router.delete(
    '/destinations/:id',
    validateRequest(destinationIdParamValidation),
    adminController.deleteDestination
  );
  router.patch(
    '/destinations/:id/publish',
    validateRequest(destinationIdParamValidation),
    adminController.publishDestination
  );
  router.patch(
    '/destinations/:id/reject',
    validateRequest(rejectDestinationValidation),
    adminController.rejectDestination
  );
  router.patch(
    '/destinations/:id/archive',
    validateRequest(destinationIdParamValidation),
    adminController.archiveDestination
  );

  // Destination & Platform Media Management
  router.get(
    '/media',
    validateRequest(adminMediaQueryValidation),
    adminController.listMediaAssets
  );
  router.patch(
    '/media/:id/moderate',
    validateRequest(adminModerateMediaValidation),
    adminController.moderateMediaAsset
  );
  router.post(
    '/media/destinations',
    handleSingleImageUpload,
    adminController.uploadDestinationImage
  );
  router.delete(
    '/media/destinations',
    validateRequest(deleteMediaValidation),
    adminController.deleteDestinationMedia
  );

  // User Management
  router.get(
    '/users',
    validateRequest(adminUsersQueryValidation),
    adminController.listUsers
  );
  router.get(
    '/users/:id',
    validateRequest(adminUserIdParamValidation),
    adminController.getUser
  );
  router.patch(
    '/users/:id/status',
    validateRequest(updateUserStatusValidation),
    adminController.updateUserStatus
  );

  // Seller Verification Management
  router.get(
    '/sellers/verifications',
    validateRequest(sellerVerificationsQueryValidation),
    adminController.listSellerVerifications
  );
  router.get(
    '/sellers/:id',
    validateRequest(adminUserIdParamValidation),
    adminController.getSellerVerification
  );
  router.get(
    '/sellers/:id/documents/:docId',
    validateRequest(adminSellerDocParamValidation),
    adminController.getSellerDocumentAccess
  );
  router.patch(
    '/sellers/:id/approve',
    validateRequest(adminUserIdParamValidation),
    adminController.approveSeller
  );
  router.patch(
    '/sellers/:id/reject',
    validateRequest(rejectSellerValidation),
    adminController.rejectSeller
  );

  // Listing Moderation
  router.get(
    '/listings',
    validateRequest(adminListingsQueryValidation),
    adminController.listListings
  );
  router.get(
    '/listings/:id',
    validateRequest(adminUserIdParamValidation),
    adminController.getListing
  );
  router.patch(
    '/listings/:id/approve',
    validateRequest(adminUserIdParamValidation),
    adminController.approveListing
  );
  router.patch(
    '/listings/:id/reject',
    validateRequest(adminListingReasonValidation),
    adminController.rejectListing
  );
  router.patch(
    '/listings/:id/suspend',
    validateRequest(adminListingReasonValidation),
    adminController.suspendListing
  );
  router.patch(
    '/listings/:id/reinstate',
    validateRequest(adminUserIdParamValidation),
    adminController.reinstateListing
  );
  router.patch(
    '/listings/:id/archive',
    validateRequest(adminUserIdParamValidation),
    adminController.archiveListing
  );

  // Immutable Audit Logs
  router.get(
    '/audit-logs',
    validateRequest(auditLogsQueryValidation),
    adminController.getAuditLogs
  );

  return router;
}
