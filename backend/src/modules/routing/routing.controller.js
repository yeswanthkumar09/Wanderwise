import { asyncHandler } from '../../utils/asyncHandler.js';
import * as routingService from './routing.service.js';

export const calculateRoute = asyncHandler(async (req, res) => {
  const route = await routingService.calculateRoute(req.body);
  res.status(200).json({ success: true, data: { route } });
});

export const calculateRouteMatrix = asyncHandler(async (req, res) => {
  const matrix = await routingService.calculateRouteMatrix(req.body);
  res.status(200).json({ success: true, data: { matrix } });
});

export const optimizeTripRoute = asyncHandler(async (req, res) => {
  const data = await routingService.optimizeMultiStopRoute({
    tripId: req.params.tripId,
    userId: req.user.id,
    ...req.body,
  });
  res.status(200).json({ success: true, data });
});

export const optimizeItinerary = asyncHandler(async (req, res) => {
  const data = await routingService.optimizeItinerary({
    tripId: req.params.tripId,
    userId: req.user.id,
    ...req.body,
  });
  res.status(200).json({ success: true, data });
});

export const applyItineraryOptimization = asyncHandler(async (req, res) => {
  const data = await routingService.applyItineraryOptimization({
    tripId: req.params.tripId,
    userId: req.user.id,
    userRole: req.user.role,
    dayId: req.body.dayId,
    orderedActivityIds: req.body.orderedActivityIds,
    requestId: req.requestId,
  });
  res.status(200).json({
    success: true,
    message: 'Optimized itinerary order applied.',
    data,
  });
});

export const validateTripFeasibility = asyncHandler(async (req, res) => {
  const data = await routingService.validateTripFeasibility({
    tripId: req.params.tripId,
    userId: req.user.id,
  });
  res.status(200).json({ success: true, data });
});
