import { Router } from 'express';
import { authenticate, authorizeRoles } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validate.middleware.js';
import { USER_ROLES } from '../users/user.model.js';
import * as destinationController from './destination.controller.js';
import {
  publicDiscoverQueryValidation,
  publicSlugParamValidation,
  savedDestinationParamValidation,
  savedListQueryValidation,
} from './destination.validation.js';

export function createDestinationRouter() {
  const router = Router();

  // Authenticated Customer Saved Destinations (registered before /:slug!)
  router.get(
    '/saved',
    authenticate,
    authorizeRoles(USER_ROLES.CUSTOMER),
    validateRequest(savedListQueryValidation),
    destinationController.getSavedDestinations
  );

  router.get(
    '/:destinationId/saved-status',
    authenticate,
    authorizeRoles(USER_ROLES.CUSTOMER),
    validateRequest(savedDestinationParamValidation),
    destinationController.getSavedDestinationStatus
  );

  router.post(
    '/:destinationId/save',
    authenticate,
    authorizeRoles(USER_ROLES.CUSTOMER),
    validateRequest(savedDestinationParamValidation),
    destinationController.saveDestination
  );

  router.delete(
    '/:destinationId/save',
    authenticate,
    authorizeRoles(USER_ROLES.CUSTOMER),
    validateRequest(savedDestinationParamValidation),
    destinationController.unsaveDestination
  );

  // Public Discovery & Detail Endpoints (published destinations only)
  router.get(
    '/',
    validateRequest(publicDiscoverQueryValidation),
    destinationController.discoverDestinations
  );

  router.get(
    '/:slug',
    validateRequest(publicSlugParamValidation),
    destinationController.getDestinationBySlug
  );

  return router;
}
