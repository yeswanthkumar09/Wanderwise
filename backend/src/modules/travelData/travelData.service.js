import {
  assertPublishableMediaItems,
  resolveVerifiedMedia,
  resolveVerifiedMediaBatch,
  toEmbeddedMediaItem,
} from '../../services/media.service.js';
import { AppError } from '../../utils/AppError.js';
import {
  syncActivityKnowledge,
  syncTravelKnowledgeRecord,
} from '../ai/ai.retrieval.service.js';
import { recordAuditLog } from '../audit/audit.service.js';
import { Destination } from '../destinations/destination.model.js';
import { invalidateAllRecommendationCaches } from '../recommendations/recommendation.cache.js';
import { Activity } from './models/activity.model.js';
import { Attraction } from './models/attraction.model.js';
import { DestinationBudget } from './models/destinationBudget.model.js';
import {
  KNOWLEDGE_PERMITTED_TRANSITIONS,
  KNOWLEDGE_PUBLICATION_STATUSES,
} from './models/provenance.schema.js';
import { SampleItinerary } from './models/sampleItinerary.model.js';
import { TravelGuide } from './models/travelGuide.model.js';
import * as repo from './travelData.repository.js';

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 170);
}

async function ensureDestinationExists(destinationId) {
  const dest = await Destination.findById(destinationId).select('_id name slug').lean();
  if (!dest) {
    throw new AppError(404, 'DESTINATION_NOT_FOUND', 'Referenced destination was not found');
  }
  return dest;
}

function getModelByEntity(entity) {
  if (entity === 'attraction') return { Model: Attraction, entityType: 'ATTRACTION' };
  if (entity === 'guide') return { Model: TravelGuide, entityType: 'TRAVEL_GUIDE' };
  if (entity === 'budget') return { Model: DestinationBudget, entityType: 'DESTINATION_BUDGET' };
  if (entity === 'sample-itinerary') {
    return { Model: SampleItinerary, entityType: 'SAMPLE_ITINERARY' };
  }
  throw new AppError(400, 'INVALID_ENTITY', 'Unsupported travel knowledge entity');
}

// ------------------------------------------------------------------
// Public Read-Only Services
// ------------------------------------------------------------------
export async function listPublicDestinations(query) {
  return repo.findPublishedDestinations(query);
}

export async function getPublicDestinationBySlug(slug) {
  const destination = await repo.findPublishedDestinationBySlug(slug);
  if (!destination) {
    throw new AppError(404, 'DESTINATION_NOT_FOUND', 'Published destination was not found');
  }
  const [attractions, guides, budgets, sampleItineraries] = await Promise.all([
    repo.findPublishedAttractions({ destinationId: destination._id, page: 1, limit: 20 }),
    repo.findPublishedGuidesByDestination(destination._id),
    repo.findPublishedBudgetsByDestination(destination._id),
    repo.findPublishedItinerariesByDestination(destination._id),
  ]);

  return {
    destination,
    attractions: attractions.items,
    guides,
    budgets,
    sampleItineraries,
  };
}

export async function listPublicAttractions(query) {
  return repo.findPublishedAttractions(query);
}

export async function listDestinationAttractions(destinationId, query = {}) {
  const dest = await repo.findPublishedDestinationById(destinationId);
  if (!dest) {
    throw new AppError(404, 'DESTINATION_NOT_FOUND', 'Published destination was not found');
  }
  return repo.findPublishedAttractions({
    destinationId,
    page: query.page || 1,
    limit: query.limit || 20,
  });
}

export async function listPublicActivities() {
  const items = await repo.findActiveActivities();
  return { items };
}

export async function listDestinationGuides(destinationId) {
  const dest = await repo.findPublishedDestinationById(destinationId);
  if (!dest) {
    throw new AppError(404, 'DESTINATION_NOT_FOUND', 'Published destination was not found');
  }
  const items = await repo.findPublishedGuidesByDestination(destinationId);
  return { items };
}

export async function listDestinationBudgets(destinationId) {
  const dest = await repo.findPublishedDestinationById(destinationId);
  if (!dest) {
    throw new AppError(404, 'DESTINATION_NOT_FOUND', 'Published destination was not found');
  }
  const items = await repo.findPublishedBudgetsByDestination(destinationId);
  return { items };
}

export async function listDestinationSampleItineraries(destinationId) {
  const dest = await repo.findPublishedDestinationById(destinationId);
  if (!dest) {
    throw new AppError(404, 'DESTINATION_NOT_FOUND', 'Published destination was not found');
  }
  const items = await repo.findPublishedItinerariesByDestination(destinationId);
  return { items };
}

// ------------------------------------------------------------------
// Admin Activity Taxonomy Services
// ------------------------------------------------------------------
export async function adminListActivities() {
  const items = await Activity.find({}).sort({ category: 1, name: 1 }).lean();
  return { items };
}

export async function adminCreateActivity({ payload, actorId, actorRole, requestId }) {
  const created = await Activity.create({
    ...payload,
    createdBy: actorId,
    updatedBy: actorId,
  });
  await syncActivityKnowledge(created);
  invalidateAllRecommendationCaches();
  await recordAuditLog({
    actorId,
    actorRole,
    action: 'ACTIVITY_CREATED',
    entityType: 'ACTIVITY',
    entityId: created._id,
    changedFields: Object.keys(payload),
    requestId,
  });
  return { activity: created.toObject() };
}

export async function adminUpdateActivity({ id, payload, actorId, actorRole, requestId }) {
  const doc = await Activity.findById(id);
  if (!doc) {
    throw new AppError(404, 'ACTIVITY_NOT_FOUND', 'Activity was not found');
  }
  Object.assign(doc, payload, { updatedBy: actorId });
  await doc.save();
  await syncActivityKnowledge(doc);
  invalidateAllRecommendationCaches();
  await recordAuditLog({
    actorId,
    actorRole,
    action: 'ACTIVITY_UPDATED',
    entityType: 'ACTIVITY',
    entityId: doc._id,
    changedFields: Object.keys(payload),
    requestId,
  });
  return { activity: doc.toObject() };
}

// ------------------------------------------------------------------
// Admin Knowledge Entity CRUD + Moderation Services
// ------------------------------------------------------------------
export async function adminListKnowledge({ entity, query }) {
  const { Model } = getModelByEntity(entity);
  const { destinationId, publicationStatus, q, page = 1, limit = 20 } = query;
  const filter = {};
  if (destinationId) filter.destinationId = destinationId;
  if (publicationStatus) filter.publicationStatus = publicationStatus;
  if (q && (entity === 'attraction' || entity === 'guide' || entity === 'sample-itinerary')) {
    const safe = String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(safe, 'i');
    filter.$or = [{ title: regex }, { name: regex }];
  }

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    Model.find(filter)
      .select('+sourceMetadata.verificationNotes +rejectionReason')
      .populate('destinationId', 'name slug country stateProvince')
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Model.countDocuments(filter),
  ]);

  return { items, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

export async function adminCreateKnowledge({ entity, payload, actorId, actorRole, requestId }) {
  const { Model, entityType } = getModelByEntity(entity);
  await ensureDestinationExists(payload.destinationId);

  const data = { ...payload };
  if ((entity === 'attraction' || entity === 'guide' || entity === 'sample-itinerary') && !data.slug) {
    data.slug = `${slugify(data.name || data.title)}-${Date.now().toString(36).slice(-4)}`;
  }

  if (entity === 'budget' && data.dailyTotalEstimate === undefined) {
    data.dailyTotalEstimate =
      Number(data.accommodationEstimate || 0) +
      Number(data.foodEstimate || 0) +
      Number(data.localTransportEstimate || 0) +
      Number(data.activitiesEstimate || 0);
  }

  if (entity === 'attraction' && data.imageAssets !== undefined) {
    const resolved = await resolveVerifiedMedia({ gallery: data.imageAssets });
    data.imageAssets = resolved.gallery ?? [];
  } else if (entity === 'guide') {
    if (data.coverImage !== undefined || data.imageAssets !== undefined) {
      const resolved = await resolveVerifiedMedia({
        coverImage: data.coverImage,
        gallery: data.imageAssets,
      });
      if (resolved.coverImage !== undefined) data.coverImage = resolved.coverImage;
      if (resolved.gallery !== undefined) data.imageAssets = resolved.gallery;
    }
  } else if (entity === 'sample-itinerary') {
    const dayImages = (data.days || []).map((d) => d?.image).filter(Boolean);
    const refs = [...(data.coverImage ? [data.coverImage] : []), ...dayImages];
    if (refs.length > 0) {
      const assetMap = await resolveVerifiedMediaBatch({ items: refs });
      if (data.coverImage?.publicId) {
        data.coverImage = toEmbeddedMediaItem(assetMap.get(data.coverImage.publicId), data.coverImage, 0);
      }
      if (Array.isArray(data.days)) {
        data.days = data.days.map((day) => ({
          ...day,
          image: day.image?.publicId
            ? toEmbeddedMediaItem(assetMap.get(day.image.publicId), day.image, 0)
            : day.image ?? null,
        }));
      }
    }
  }

  if (entity === 'guide') {
    data.authorId = actorId;
  } else {
    data.createdBy = actorId;
    data.updatedBy = actorId;
  }

  const created = await Model.create(data);
  if (created.publicationStatus === KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED) {
    invalidateAllRecommendationCaches();
    await syncTravelKnowledgeRecord(entity, created);
  }
  await recordAuditLog({
    actorId,
    actorRole,
    action: `${entityType}_CREATED`,
    entityType,
    entityId: created._id,
    changedFields: Object.keys(payload),
    requestId,
  });

  return { item: created.toObject() };
}

export async function adminUpdateKnowledge({ entity, id, payload, actorId, actorRole, requestId }) {
  const { Model, entityType } = getModelByEntity(entity);
  const doc = await Model.findById(id).select('+sourceMetadata.verificationNotes +rejectionReason');
  if (!doc) {
    throw new AppError(404, 'KNOWLEDGE_RECORD_NOT_FOUND', 'Travel knowledge record was not found');
  }
  if (payload.destinationId) {
    await ensureDestinationExists(payload.destinationId);
  }

  if (payload.sourceMetadata) {
    doc.sourceMetadata = {
      ...(doc.sourceMetadata?.toObject?.() || doc.sourceMetadata || {}),
      ...payload.sourceMetadata,
    };
    delete payload.sourceMetadata;
  }

  if (entity === 'attraction' && payload.imageAssets !== undefined) {
    const resolved = await resolveVerifiedMedia({ gallery: payload.imageAssets });
    doc.imageAssets = resolved.gallery ?? [];
    delete payload.imageAssets;
  } else if (entity === 'guide' && (payload.coverImage !== undefined || payload.imageAssets !== undefined)) {
    const resolved = await resolveVerifiedMedia({
      coverImage: payload.coverImage,
      gallery: payload.imageAssets,
    });
    if (resolved.coverImage !== undefined) doc.coverImage = resolved.coverImage;
    if (resolved.gallery !== undefined) doc.imageAssets = resolved.gallery;
    delete payload.coverImage;
    delete payload.imageAssets;
  } else if (entity === 'sample-itinerary' && (payload.coverImage !== undefined || payload.days !== undefined)) {
    const dayImages = (payload.days || []).map((d) => d?.image).filter(Boolean);
    const refs = [...(payload.coverImage?.publicId ? [payload.coverImage] : []), ...dayImages];
    const assetMap = await resolveVerifiedMediaBatch({ items: refs });
    if (payload.coverImage !== undefined) {
      doc.coverImage =
        payload.coverImage === null
          ? null
          : payload.coverImage?.publicId
            ? toEmbeddedMediaItem(assetMap.get(payload.coverImage.publicId), payload.coverImage, 0)
            : doc.coverImage;
      delete payload.coverImage;
    }
    if (Array.isArray(payload.days)) {
      payload.days = payload.days.map((day) => ({
        ...day,
        image:
          day.image === null
            ? null
            : day.image?.publicId
              ? toEmbeddedMediaItem(assetMap.get(day.image.publicId), day.image, 0)
              : day.image ?? null,
      }));
    }
  }

  Object.assign(doc, payload);
  if (entity === 'guide') {
    doc.reviewerId = actorId;
  } else {
    doc.updatedBy = actorId;
  }

  await doc.save();
  invalidateAllRecommendationCaches();
  await syncTravelKnowledgeRecord(entity, doc);
  await recordAuditLog({
    actorId,
    actorRole,
    action: `${entityType}_UPDATED`,
    entityType,
    entityId: doc._id,
    changedFields: Object.keys(payload),
    requestId,
  });

  return { item: doc.toObject() };
}

export async function adminModerateKnowledge({
  entity,
  id,
  targetStatus,
  reason = '',
  actorId,
  actorRole,
  requestId,
}) {
  const { Model, entityType } = getModelByEntity(entity);
  const doc = await Model.findById(id).select('+sourceMetadata.verificationNotes +rejectionReason');
  if (!doc) {
    throw new AppError(404, 'KNOWLEDGE_RECORD_NOT_FOUND', 'Travel knowledge record was not found');
  }

  const allowed = KNOWLEDGE_PERMITTED_TRANSITIONS[doc.publicationStatus] || [];
  if (!allowed.includes(targetStatus)) {
    throw new AppError(
      400,
      'INVALID_STATUS_TRANSITION',
      `Cannot transition from ${doc.publicationStatus} to ${targetStatus}`
    );
  }

  doc.publicationStatus = targetStatus;
  if (targetStatus === KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED) {
    const mediaToValidate = [
      doc.coverImage,
      ...(doc.imageAssets || []),
      ...((doc.days || []).map((d) => d?.image).filter(Boolean)),
    ];
    await assertPublishableMediaItems(mediaToValidate, entity);
    doc.publishedAt = new Date();
    doc.rejectionReason = '';
    if (doc.sourceMetadata) {
      doc.sourceMetadata.verificationStatus = 'VERIFIED';
      doc.sourceMetadata.lastVerifiedAt = new Date();
      doc.sourceMetadata.verifiedBy = actorId;
    }
    if (entity === 'guide' || entity === 'budget') {
      doc.lastVerifiedAt = new Date();
    }
  } else if (targetStatus === KNOWLEDGE_PUBLICATION_STATUSES.REJECTED) {
    doc.rejectionReason = reason;
  }

  if (entity === 'guide') {
    doc.reviewerId = actorId;
  } else {
    doc.updatedBy = actorId;
  }

  await doc.save();
  invalidateAllRecommendationCaches();
  await syncTravelKnowledgeRecord(entity, doc);
  await recordAuditLog({
    actorId,
    actorRole,
    action: `${entityType}_${targetStatus}`,
    entityType,
    entityId: doc._id,
    changedFields: ['publicationStatus'],
    metadata: reason ? { reason } : undefined,
    requestId,
  });

  return { item: doc.toObject() };
}
