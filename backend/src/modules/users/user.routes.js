import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validate.middleware.js';
import * as userController from './user.controller.js';
import { updateProfileValidation } from './user.validation.js';
import * as recommendationController from '../recommendations/recommendation.controller.js';
import { upsertTravelPreferencesValidation } from '../recommendations/recommendation.validation.js';

export function createUserRouter() {
  const router = Router();

  router.use(authenticate);

  router.get('/me', userController.getMyProfile);
  router.patch(
    '/me',
    validateRequest(updateProfileValidation),
    userController.updateMyProfile
  );
  router.get('/me/travel-preferences', recommendationController.getMyTravelPreferences);
  router.put(
    '/me/travel-preferences',
    validateRequest(upsertTravelPreferencesValidation),
    recommendationController.upsertMyTravelPreferences
  );

  return router;
}
