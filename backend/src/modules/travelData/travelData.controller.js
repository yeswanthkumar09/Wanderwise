import { asyncHandler } from '../../utils/asyncHandler.js';
import { KNOWLEDGE_PUBLICATION_STATUSES } from './models/provenance.schema.js';
import * as travelDataService from './travelData.service.js';

export const listPublicDestinations = asyncHandler(async (req, res) => {
  const result = await travelDataService.listPublicDestinations(req.query);
  res.status(200).json({
    success: true,
    message: 'Published travel destinations retrieved.',
    data: { items: result.items },
    meta: {
      page: result.page,
      limit: result.limit,
      total: result.total,
      totalPages: result.totalPages,
    },
  });
});

export const getPublicDestinationBySlug = asyncHandler(async (req, res) => {
  const data = await travelDataService.getPublicDestinationBySlug(req.params.slug);
  res.status(200).json({
    success: true,
    message: 'Destination travel knowledge retrieved.',
    data,
  });
});

export const listPublicAttractions = asyncHandler(async (req, res) => {
  const result = await travelDataService.listPublicAttractions(req.query);
  res.status(200).json({
    success: true,
    message: 'Published attractions retrieved.',
    data: { items: result.items },
    meta: {
      page: result.page,
      limit: result.limit,
      total: result.total,
      totalPages: result.totalPages,
    },
  });
});

export const listDestinationAttractions = asyncHandler(async (req, res) => {
  const result = await travelDataService.listDestinationAttractions(req.params.id, req.query);
  res.status(200).json({
    success: true,
    message: 'Destination attractions retrieved.',
    data: { items: result.items },
    meta: {
      page: result.page,
      limit: result.limit,
      total: result.total,
      totalPages: result.totalPages,
    },
  });
});

export const listPublicActivities = asyncHandler(async (_req, res) => {
  const data = await travelDataService.listPublicActivities();
  res.status(200).json({
    success: true,
    message: 'Activity taxonomy retrieved.',
    data,
  });
});

export const listDestinationGuides = asyncHandler(async (req, res) => {
  const data = await travelDataService.listDestinationGuides(req.params.id);
  res.status(200).json({
    success: true,
    message: 'Destination travel guides retrieved.',
    data,
  });
});

export const listDestinationBudgets = asyncHandler(async (req, res) => {
  const data = await travelDataService.listDestinationBudgets(req.params.id);
  res.status(200).json({
    success: true,
    message: 'Destination indicative budgets retrieved.',
    data,
  });
});

export const listDestinationSampleItineraries = asyncHandler(async (req, res) => {
  const data = await travelDataService.listDestinationSampleItineraries(req.params.id);
  res.status(200).json({
    success: true,
    message: 'Destination sample itineraries retrieved.',
    data,
  });
});

// Admin Controllers
export const adminListActivities = asyncHandler(async (_req, res) => {
  const data = await travelDataService.adminListActivities();
  res.status(200).json({ success: true, data });
});

export const adminCreateActivity = asyncHandler(async (req, res) => {
  const data = await travelDataService.adminCreateActivity({
    payload: req.body,
    actorId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });
  res.status(201).json({ success: true, message: 'Activity created.', data });
});

export const adminUpdateActivity = asyncHandler(async (req, res) => {
  const data = await travelDataService.adminUpdateActivity({
    id: req.params.id,
    payload: req.body,
    actorId: req.user.id,
    actorRole: req.user.role,
    requestId: req.requestId,
  });
  res.status(200).json({ success: true, message: 'Activity updated.', data });
});

export function createKnowledgeCrudHandlers(entity) {
  return {
    list: asyncHandler(async (req, res) => {
      const result = await travelDataService.adminListKnowledge({ entity, query: req.query });
      res.status(200).json({
        success: true,
        data: { items: result.items },
        meta: {
          page: result.page,
          limit: result.limit,
          total: result.total,
          totalPages: result.totalPages,
        },
      });
    }),
    create: asyncHandler(async (req, res) => {
      const data = await travelDataService.adminCreateKnowledge({
        entity,
        payload: req.body,
        actorId: req.user.id,
        actorRole: req.user.role,
        requestId: req.requestId,
      });
      res.status(201).json({ success: true, message: 'Record created.', data });
    }),
    update: asyncHandler(async (req, res) => {
      const data = await travelDataService.adminUpdateKnowledge({
        entity,
        id: req.params.id,
        payload: req.body,
        actorId: req.user.id,
        actorRole: req.user.role,
        requestId: req.requestId,
      });
      res.status(200).json({ success: true, message: 'Record updated.', data });
    }),
    publish: asyncHandler(async (req, res) => {
      const data = await travelDataService.adminModerateKnowledge({
        entity,
        id: req.params.id,
        targetStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
        actorId: req.user.id,
        actorRole: req.user.role,
        requestId: req.requestId,
      });
      res.status(200).json({ success: true, message: 'Record published.', data });
    }),
    reject: asyncHandler(async (req, res) => {
      const data = await travelDataService.adminModerateKnowledge({
        entity,
        id: req.params.id,
        targetStatus: KNOWLEDGE_PUBLICATION_STATUSES.REJECTED,
        reason: req.body.reason,
        actorId: req.user.id,
        actorRole: req.user.role,
        requestId: req.requestId,
      });
      res.status(200).json({ success: true, message: 'Record rejected.', data });
    }),
    archive: asyncHandler(async (req, res) => {
      const data = await travelDataService.adminModerateKnowledge({
        entity,
        id: req.params.id,
        targetStatus: KNOWLEDGE_PUBLICATION_STATUSES.ARCHIVED,
        actorId: req.user.id,
        actorRole: req.user.role,
        requestId: req.requestId,
      });
      res.status(200).json({ success: true, message: 'Record archived.', data });
    }),
  };
}
