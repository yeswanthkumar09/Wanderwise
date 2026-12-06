import { asyncHandler } from '../../utils/asyncHandler.js';
import * as recommendationService from './recommendation.service.js';

export const getDestinationRecommendations = asyncHandler(async (req, res) => {
  const data = await recommendationService.recommendDestinations({
    userId: req.user?.id || null,
    query: req.query,
  });
  res.status(200).json({ success: true, data });
});

export const getSimilarDestinations = asyncHandler(async (req, res) => {
  const data = await recommendationService.findSimilarDestinations({
    destinationId: req.params.destinationId,
    limit: req.query.limit,
  });
  res.status(200).json({ success: true, data });
});

export const getTripRecommendations = asyncHandler(async (req, res) => {
  const data = await recommendationService.recommendForTrip({
    tripId: req.params.tripId,
    userId: req.user.id,
    limit: req.query.limit,
  });
  res.status(200).json({ success: true, data });
});

export const submitFeedback = asyncHandler(async (req, res) => {
  const feedback = await recommendationService.recordFeedback({
    userId: req.user.id,
    payload: req.body,
  });
  res.status(201).json({
    success: true,
    message: 'Recommendation feedback recorded.',
    data: { feedback },
  });
});

export const getMyTravelPreferences = asyncHandler(async (req, res) => {
  const preferences = await recommendationService.getMyTravelPreferences({
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    data: { preferences },
  });
});

export const upsertMyTravelPreferences = asyncHandler(async (req, res) => {
  const preferences = await recommendationService.upsertMyTravelPreferences({
    userId: req.user.id,
    payload: req.body,
  });
  res.status(200).json({
    success: true,
    message: 'Travel preferences saved.',
    data: { preferences },
  });
});
