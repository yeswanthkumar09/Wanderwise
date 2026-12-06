import { Router } from 'express';
import { authenticate, authorizeRoles } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validate.middleware.js';
import { USER_ROLES } from '../users/user.model.js';
import * as controller from './travelData.controller.js';
import {
  adminListQueryValidation,
  createActivityValidation,
  createAttractionValidation,
  createBudgetValidation,
  createGuideValidation,
  createSampleItineraryValidation,
  idParamValidation,
  publicAttractionsQueryValidation,
  publicDestinationsQueryValidation,
  rejectKnowledgeValidation,
  slugParamValidation,
  updateActivityValidation,
  updateAttractionValidation,
  updateBudgetValidation,
  updateGuideValidation,
  updateSampleItineraryValidation,
} from './travelData.validation.js';

export function createTravelDataRouter() {
  const router = Router();

  router.get(
    '/destinations',
    validateRequest(publicDestinationsQueryValidation),
    controller.listPublicDestinations
  );
  router.get(
    '/destinations/:slug',
    validateRequest(slugParamValidation),
    controller.getPublicDestinationBySlug
  );
  router.get(
    '/destinations/:id/attractions',
    validateRequest(idParamValidation),
    controller.listDestinationAttractions
  );
  router.get(
    '/destinations/:id/guides',
    validateRequest(idParamValidation),
    controller.listDestinationGuides
  );
  router.get(
    '/destinations/:id/budget',
    validateRequest(idParamValidation),
    controller.listDestinationBudgets
  );
  router.get(
    '/destinations/:id/sample-itineraries',
    validateRequest(idParamValidation),
    controller.listDestinationSampleItineraries
  );
  router.get(
    '/attractions',
    validateRequest(publicAttractionsQueryValidation),
    controller.listPublicAttractions
  );
  router.get('/activities', controller.listPublicActivities);

  return router;
}

export function createAdminTravelDataRouter() {
  const router = Router();
  router.use(authenticate, authorizeRoles(USER_ROLES.ADMIN));

  router.get('/activities', controller.adminListActivities);
  router.post(
    '/activities',
    validateRequest(createActivityValidation),
    controller.adminCreateActivity
  );
  router.patch(
    '/activities/:id',
    validateRequest(updateActivityValidation),
    controller.adminUpdateActivity
  );

  const registerKnowledgeRoutes = (prefix, entity, createValidation, updateValidation) => {
    const handlers = controller.createKnowledgeCrudHandlers(entity);
    router.get(`/${prefix}`, validateRequest(adminListQueryValidation), handlers.list);
    router.post(`/${prefix}`, validateRequest(createValidation), handlers.create);
    router.patch(`/${prefix}/:id`, validateRequest(updateValidation), handlers.update);
    router.patch(`/${prefix}/:id/publish`, validateRequest(idParamValidation), handlers.publish);
    router.patch(
      `/${prefix}/:id/reject`,
      validateRequest(rejectKnowledgeValidation),
      handlers.reject
    );
    router.patch(`/${prefix}/:id/archive`, validateRequest(idParamValidation), handlers.archive);
  };

  registerKnowledgeRoutes('attractions', 'attraction', createAttractionValidation, updateAttractionValidation);
  registerKnowledgeRoutes('guides', 'guide', createGuideValidation, updateGuideValidation);
  registerKnowledgeRoutes('budgets', 'budget', createBudgetValidation, updateBudgetValidation);
  registerKnowledgeRoutes(
    'sample-itineraries',
    'sample-itinerary',
    createSampleItineraryValidation,
    updateSampleItineraryValidation
  );

  return router;
}
