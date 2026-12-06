import { asyncHandler } from '../../utils/asyncHandler.js';
import * as collaborationService from './collaboration.service.js';
import * as itineraryService from './itinerary.service.js';
import * as tripService from './trip.service.js';

export const createTrip = asyncHandler(async (req, res) => {
  const trip = await tripService.createTrip({
    userId: req.user.id,
    userRole: req.user.role,
    payload: req.body,
    requestId: req.requestId,
  });
  res.status(201).json({
    success: true,
    message: 'Trip created successfully.',
    data: { trip },
  });
});

export const listMyTrips = asyncHandler(async (req, res) => {
  const result = await tripService.listMyTrips({
    userId: req.user.id,
    query: req.query,
  });
  res.status(200).json({
    success: true,
    data: result,
  });
});

export const getTripDetails = asyncHandler(async (req, res) => {
  const data = await tripService.getTripDetails({
    tripId: req.params.tripId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    data,
  });
});

export const updateTrip = asyncHandler(async (req, res) => {
  const data = await tripService.updateTrip({
    tripId: req.params.tripId,
    userId: req.user.id,
    userRole: req.user.role,
    payload: req.body,
    requestId: req.requestId,
  });
  res.status(200).json({
    success: true,
    message: 'Trip updated successfully.',
    data,
  });
});

export const archiveTrip = asyncHandler(async (req, res) => {
  const trip = await tripService.archiveTrip({
    tripId: req.params.tripId,
    userId: req.user.id,
    userRole: req.user.role,
    requestId: req.requestId,
  });
  res.status(200).json({
    success: true,
    message: 'Trip archived successfully.',
    data: { trip },
  });
});

export const restoreTrip = asyncHandler(async (req, res) => {
  const trip = await tripService.restoreTrip({
    tripId: req.params.tripId,
    userId: req.user.id,
    userRole: req.user.role,
    requestId: req.requestId,
  });
  res.status(200).json({
    success: true,
    message: 'Trip restored successfully.',
    data: { trip },
  });
});

export const deleteTrip = asyncHandler(async (req, res) => {
  const data = await tripService.deleteTrip({
    tripId: req.params.tripId,
    userId: req.user.id,
    userRole: req.user.role,
    requestId: req.requestId,
  });
  res.status(200).json({
    success: true,
    message: 'Trip permanently deleted.',
    data,
  });
});

export const duplicateTrip = asyncHandler(async (req, res) => {
  const trip = await tripService.duplicateTrip({
    tripId: req.params.tripId,
    userId: req.user.id,
    userRole: req.user.role,
    requestId: req.requestId,
  });
  res.status(201).json({
    success: true,
    message: 'Trip duplicated as draft.',
    data: { trip },
  });
});

export const getBudgetSummary = asyncHandler(async (req, res) => {
  const budgetSummary = await tripService.getBudgetSummary({
    tripId: req.params.tripId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    data: { budgetSummary },
  });
});

export const updateTripBudget = asyncHandler(async (req, res) => {
  const budgetSummary = await tripService.updateTripBudget({
    tripId: req.params.tripId,
    userId: req.user.id,
    payload: req.body,
  });
  res.status(200).json({
    success: true,
    message: 'Trip budget updated.',
    data: { budgetSummary },
  });
});

export const getItinerary = asyncHandler(async (req, res) => {
  const itinerary = await itineraryService.getItinerary({
    tripId: req.params.tripId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    data: itinerary,
  });
});

export const generateItineraryDays = asyncHandler(async (req, res) => {
  const itinerary = await itineraryService.generateItineraryDays({
    tripId: req.params.tripId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    message: 'Itinerary days synchronized with trip dates.',
    data: itinerary,
  });
});

export const updateItineraryDay = asyncHandler(async (req, res) => {
  const day = await itineraryService.updateItineraryDay({
    tripId: req.params.tripId,
    dayId: req.params.dayId,
    userId: req.user.id,
    payload: req.body,
  });
  res.status(200).json({
    success: true,
    message: 'Itinerary day updated.',
    data: { day },
  });
});

export const addActivity = asyncHandler(async (req, res) => {
  const data = await itineraryService.addActivity({
    tripId: req.params.tripId,
    userId: req.user.id,
    payload: req.body,
  });
  res.status(201).json({
    success: true,
    message:
      data.warnings.length > 0
        ? `Activity added with scheduling warning: ${data.warnings[0]}`
        : 'Activity added to itinerary.',
    data,
  });
});

export const updateActivity = asyncHandler(async (req, res) => {
  const data = await itineraryService.updateActivity({
    tripId: req.params.tripId,
    activityId: req.params.activityId,
    userId: req.user.id,
    payload: req.body,
  });
  res.status(200).json({
    success: true,
    message:
      data.warnings.length > 0
        ? `Activity updated with scheduling warning: ${data.warnings[0]}`
        : 'Activity updated.',
    data,
  });
});

export const deleteActivity = asyncHandler(async (req, res) => {
  const data = await itineraryService.deleteActivity({
    tripId: req.params.tripId,
    activityId: req.params.activityId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    message: 'Activity removed from itinerary.',
    data,
  });
});

export const reorderActivities = asyncHandler(async (req, res) => {
  const data = await itineraryService.reorderActivities({
    tripId: req.params.tripId,
    dayId: req.params.dayId,
    userId: req.user.id,
    orderedActivityIds: req.body.orderedActivityIds,
  });
  res.status(200).json({
    success: true,
    message: 'Activities reordered.',
    data,
  });
});

export const moveActivity = asyncHandler(async (req, res) => {
  const data = await itineraryService.moveActivity({
    tripId: req.params.tripId,
    activityId: req.params.activityId,
    userId: req.user.id,
    targetDayId: req.body.targetDayId,
    targetOrder: req.body.targetOrder,
  });
  res.status(200).json({
    success: true,
    message:
      data.warnings.length > 0
        ? `Activity moved with scheduling warning: ${data.warnings[0]}`
        : 'Activity moved.',
    data,
  });
});

export const updateActivityStatus = asyncHandler(async (req, res) => {
  const data = await itineraryService.updateActivityStatus({
    tripId: req.params.tripId,
    activityId: req.params.activityId,
    userId: req.user.id,
    status: req.body.status,
  });
  res.status(200).json({
    success: true,
    message: 'Activity status updated.',
    data,
  });
});

export const duplicateActivity = asyncHandler(async (req, res) => {
  const data = await itineraryService.duplicateActivity({
    tripId: req.params.tripId,
    activityId: req.params.activityId,
    userId: req.user.id,
  });
  res.status(201).json({
    success: true,
    message: 'Activity duplicated.',
    data,
  });
});

export const validateItinerary = asyncHandler(async (req, res) => {
  const data = await itineraryService.validateItinerary({
    tripId: req.params.tripId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    data,
  });
});

export const listMembers = asyncHandler(async (req, res) => {
  const data = await collaborationService.listMembersAndInvitations({
    tripId: req.params.tripId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    data,
  });
});

export const inviteMember = asyncHandler(async (req, res) => {
  const invitation = await collaborationService.inviteMember({
    tripId: req.params.tripId,
    userId: req.user.id,
    email: req.body.email,
    role: req.body.role,
  });
  res.status(201).json({
    success: true,
    message: 'Trip invitation sent.',
    data: { invitation },
  });
});

export const listMyInvitations = asyncHandler(async (req, res) => {
  const invitations = await collaborationService.listMyPendingInvitations({
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    data: { invitations },
  });
});

export const acceptInvitationById = asyncHandler(async (req, res) => {
  const data = await collaborationService.acceptInvitation({
    invitationId: req.params.invitationId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    message: 'Invitation accepted. You are now a member of this trip.',
    data,
  });
});

export const rejectInvitationById = asyncHandler(async (req, res) => {
  const invitation = await collaborationService.rejectInvitation({
    invitationId: req.params.invitationId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    message: 'Invitation declined.',
    data: { invitation },
  });
});

export const acceptInvitationByToken = asyncHandler(async (req, res) => {
  const data = await collaborationService.acceptInvitation({
    token: req.body.token,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    message: 'Invitation accepted. You are now a member of this trip.',
    data,
  });
});

export const rejectInvitationByToken = asyncHandler(async (req, res) => {
  const invitation = await collaborationService.rejectInvitation({
    token: req.body.token,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    message: 'Invitation declined.',
    data: { invitation },
  });
});

export const revokeInvitation = asyncHandler(async (req, res) => {
  const invitation = await collaborationService.revokeInvitation({
    tripId: req.params.tripId,
    invitationId: req.params.invitationId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    message: 'Invitation revoked.',
    data: { invitation },
  });
});

export const updateMemberRole = asyncHandler(async (req, res) => {
  const member = await collaborationService.updateMemberRole({
    tripId: req.params.tripId,
    memberId: req.params.memberId,
    userId: req.user.id,
    role: req.body.role,
  });
  res.status(200).json({
    success: true,
    message: 'Member role updated.',
    data: { member },
  });
});

export const removeMember = asyncHandler(async (req, res) => {
  const data = await collaborationService.removeMember({
    tripId: req.params.tripId,
    memberId: req.params.memberId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    message: 'Member removed from trip.',
    data,
  });
});

export const listComments = asyncHandler(async (req, res) => {
  const data = await collaborationService.listComments({
    tripId: req.params.tripId,
    userId: req.user.id,
    page: req.query.page,
    limit: req.query.limit,
  });
  res.status(200).json({
    success: true,
    data,
  });
});

export const createComment = asyncHandler(async (req, res) => {
  const comment = await collaborationService.createComment({
    tripId: req.params.tripId,
    userId: req.user.id,
    body: req.body.body,
    parentCommentId: req.body.parentCommentId || null,
  });
  res.status(201).json({
    success: true,
    message: 'Comment added.',
    data: { comment },
  });
});

export const updateComment = asyncHandler(async (req, res) => {
  const comment = await collaborationService.updateComment({
    tripId: req.params.tripId,
    commentId: req.params.commentId,
    userId: req.user.id,
    body: req.body.body,
  });
  res.status(200).json({
    success: true,
    message: 'Comment updated.',
    data: { comment },
  });
});

export const deleteComment = asyncHandler(async (req, res) => {
  const data = await collaborationService.deleteComment({
    tripId: req.params.tripId,
    commentId: req.params.commentId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    message: 'Comment deleted.',
    data,
  });
});
