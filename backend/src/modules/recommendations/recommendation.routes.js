import { Router } from 'express';
import { authenticate, optionalAuthenticate } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validate.middleware.js';
import * as recommendationController from './recommendation.controller.js';
import {
  destinationRecommendationsQueryValidation,
  recommendationFeedbackValidation,
  similarDestinationsValidation,
} from './recommendation.validation.js';

export function createRecommendationRouter() {
  const router = Router();

  router.get(
    '/destinations',
    optionalAuthenticate,
    validateRequest(destinationRecommendationsQueryValidation),
    recommendationController.getDestinationRecommendations
  );

  router.get(
    '/similar/:destinationId',
    validateRequest(similarDestinationsValidation),
    recommendationController.getSimilarDestinations
  );

  router.post(
    '/feedback',
    authenticate,
    validateRequest(recommendationFeedbackValidation),
    recommendationController.submitFeedback
  );

  return router;
}
