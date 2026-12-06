import { Router } from 'express';
import { authenticate, authorizeRoles } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validate.middleware.js';
import { USER_ROLES } from '../users/user.model.js';
import { createExpenseRouter } from '../expenses/expense.routes.js';
import * as recommendationController from '../recommendations/recommendation.controller.js';
import { tripRecommendationsValidation } from '../recommendations/recommendation.validation.js';
import * as routingController from '../routing/routing.controller.js';
import {
  applyItineraryOptimizationValidation,
  optimizeItineraryValidation,
  optimizeTripRouteValidation,
  tripFeasibilityValidation,
} from '../routing/routing.validation.js';
import * as tripController from './trip.controller.js';
import {
  addActivityValidation,
  createCommentValidation,
  createTripValidation,
  invitationIdOnlyParamValidation,
  inviteMemberValidation,
  listCommentsQueryValidation,
  listTripsQueryValidation,
  moveActivityValidation,
  reorderActivitiesValidation,
  tokenActionValidation,
  tripActivityParamValidation,
  tripCommentParamValidation,
  tripIdParamValidation,
  tripInvitationParamValidation,
  tripMemberParamValidation,
  updateActivityStatusValidation,
  updateActivityValidation,
  updateBudgetValidation,
  updateCommentValidation,
  updateDayValidation,
  updateMemberRoleValidation,
  updateTripValidation,
} from './trip.validation.js';

export function createTripRouter() {
  const router = Router();
  router.use(authenticate, authorizeRoles(USER_ROLES.CUSTOMER));

  // Invitations for current user (must be registered before /:tripId)
  router.get('/invitations/mine', tripController.listMyInvitations);
  router.post(
    '/invitations/accept-token',
    validateRequest(tokenActionValidation),
    tripController.acceptInvitationByToken
  );
  router.post(
    '/invitations/reject-token',
    validateRequest(tokenActionValidation),
    tripController.rejectInvitationByToken
  );
  router.post(
    '/invitations/:invitationId/accept',
    validateRequest(invitationIdOnlyParamValidation),
    tripController.acceptInvitationById
  );
  router.post(
    '/invitations/:invitationId/reject',
    validateRequest(invitationIdOnlyParamValidation),
    tripController.rejectInvitationById
  );

  // Trip CRUD & lifecycle
  router.post('/', validateRequest(createTripValidation), tripController.createTrip);
  router.get('/', validateRequest(listTripsQueryValidation), tripController.listMyTrips);
  router.get('/:tripId', validateRequest(tripIdParamValidation), tripController.getTripDetails);
  router.patch('/:tripId', validateRequest(updateTripValidation), tripController.updateTrip);
  router.post('/:tripId/archive', validateRequest(tripIdParamValidation), tripController.archiveTrip);
  router.post('/:tripId/restore', validateRequest(tripIdParamValidation), tripController.restoreTrip);
  router.post('/:tripId/duplicate', validateRequest(tripIdParamValidation), tripController.duplicateTrip);
  router.delete('/:tripId', validateRequest(tripIdParamValidation), tripController.deleteTrip);

  // Budget
  router.get(
    '/:tripId/budget',
    validateRequest(tripIdParamValidation),
    tripController.getBudgetSummary
  );
  router.patch(
    '/:tripId/budget',
    validateRequest(updateBudgetValidation),
    tripController.updateTripBudget
  );

  // Itinerary & Activities
  router.get(
    '/:tripId/itinerary',
    validateRequest(tripIdParamValidation),
    tripController.getItinerary
  );
  router.post(
    '/:tripId/itinerary/generate-days',
    validateRequest(tripIdParamValidation),
    tripController.generateItineraryDays
  );
  router.patch(
    '/:tripId/itinerary/days/:dayId',
    validateRequest(updateDayValidation),
    tripController.updateItineraryDay
  );
  router.post(
    '/:tripId/itinerary/activities',
    validateRequest(addActivityValidation),
    tripController.addActivity
  );
  router.patch(
    '/:tripId/itinerary/activities/:activityId',
    validateRequest(updateActivityValidation),
    tripController.updateActivity
  );
  router.delete(
    '/:tripId/itinerary/activities/:activityId',
    validateRequest(tripActivityParamValidation),
    tripController.deleteActivity
  );
  router.post(
    '/:tripId/itinerary/days/:dayId/reorder',
    validateRequest(reorderActivitiesValidation),
    tripController.reorderActivities
  );
  router.post(
    '/:tripId/itinerary/activities/:activityId/move',
    validateRequest(moveActivityValidation),
    tripController.moveActivity
  );
  router.patch(
    '/:tripId/itinerary/activities/:activityId/status',
    validateRequest(updateActivityStatusValidation),
    tripController.updateActivityStatus
  );
  router.post(
    '/:tripId/itinerary/activities/:activityId/duplicate',
    validateRequest(tripActivityParamValidation),
    tripController.duplicateActivity
  );
  router.post(
    '/:tripId/validate-itinerary',
    validateRequest(tripIdParamValidation),
    tripController.validateItinerary
  );

  // Collaboration & Members
  router.get(
    '/:tripId/members',
    validateRequest(tripIdParamValidation),
    tripController.listMembers
  );
  router.post(
    '/:tripId/invitations',
    validateRequest(inviteMemberValidation),
    tripController.inviteMember
  );
  router.post(
    '/:tripId/invitations/:invitationId/revoke',
    validateRequest(tripInvitationParamValidation),
    tripController.revokeInvitation
  );
  router.patch(
    '/:tripId/members/:memberId',
    validateRequest(updateMemberRoleValidation),
    tripController.updateMemberRole
  );
  router.delete(
    '/:tripId/members/:memberId',
    validateRequest(tripMemberParamValidation),
    tripController.removeMember
  );

  // Comments
  router.get(
    '/:tripId/comments',
    validateRequest(listCommentsQueryValidation),
    tripController.listComments
  );
  router.post(
    '/:tripId/comments',
    validateRequest(createCommentValidation),
    tripController.createComment
  );
  router.patch(
    '/:tripId/comments/:commentId',
    validateRequest(updateCommentValidation),
    tripController.updateComment
  );
  router.delete(
    '/:tripId/comments/:commentId',
    validateRequest(tripCommentParamValidation),
    tripController.deleteComment
  );

  // Phase 5: Expense Management & Budget Intelligence
  router.use('/:tripId', createExpenseRouter());

  // Phase 6: Trip Recommendations, Route Optimization, Itinerary Optimization & Feasibility
  router.get(
    '/:tripId/recommendations',
    validateRequest(tripRecommendationsValidation),
    recommendationController.getTripRecommendations
  );
  router.post(
    '/:tripId/route/optimize',
    validateRequest(optimizeTripRouteValidation),
    routingController.optimizeTripRoute
  );
  router.post(
    '/:tripId/itinerary/optimize',
    validateRequest(optimizeItineraryValidation),
    routingController.optimizeItinerary
  );
  router.post(
    '/:tripId/itinerary/optimize/apply',
    validateRequest(applyItineraryOptimizationValidation),
    routingController.applyItineraryOptimization
  );
  router.get(
    '/:tripId/feasibility',
    validateRequest(tripFeasibilityValidation),
    routingController.validateTripFeasibility
  );

  return router;
}
