import { asyncHandler } from '../../utils/asyncHandler.js';
import * as destinationService from './destination.service.js';

export const discoverDestinations = asyncHandler(async (req, res) => {
  const result = await destinationService.listPublicDestinations(req.query);
  res.status(200).json({
    success: true,
    message: 'Published destinations retrieved.',
    data: {
      items: result.items,
      facets: result.facets,
    },
    meta: result.meta,
  });
});

export const getDestinationBySlug = asyncHandler(async (req, res) => {
  const result = await destinationService.getPublicDestinationBySlug(req.params.slug);
  res.status(200).json({
    success: true,
    message: 'Destination details retrieved.',
    data: result,
  });
});

export const getSavedDestinations = asyncHandler(async (req, res) => {
  const result = await destinationService.listSavedDestinations({
    userId: req.user.id,
    page: req.query.page,
    limit: req.query.limit,
  });

  res.status(200).json({
    success: true,
    message: 'Saved destinations retrieved.',
    data: { items: result.items },
    meta: result.meta,
  });
});

export const saveDestination = asyncHandler(async (req, res) => {
  const saved = await destinationService.saveDestinationForUser({
    userId: req.user.id,
    destinationId: req.params.destinationId,
  });

  res.status(201).json({
    success: true,
    message: 'Destination saved to your collection.',
    data: saved,
  });
});

export const unsaveDestination = asyncHandler(async (req, res) => {
  await destinationService.removeSavedDestinationForUser({
    userId: req.user.id,
    destinationId: req.params.destinationId,
  });

  res.status(200).json({
    success: true,
    message: 'Destination removed from saved collection.',
  });
});

export const getSavedDestinationStatus = asyncHandler(async (req, res) => {
  const result = await destinationService.getSavedDestinationStatus({
    userId: req.user.id,
    destinationId: req.params.destinationId,
  });

  res.status(200).json({
    success: true,
    message: 'Saved status retrieved.',
    data: result,
  });
});
