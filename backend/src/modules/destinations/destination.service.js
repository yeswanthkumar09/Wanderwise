import mongoose from 'mongoose';
import { getEnv } from '../../config/env.js';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../audit/auditLog.model.js';
import { recordAuditLog } from '../audit/audit.service.js';
import { syncDestinationAndChildrenKnowledge } from '../ai/ai.retrieval.service.js';
import { invalidateAllRecommendationCaches } from '../recommendations/recommendation.cache.js';
import { resolveVerifiedMedia, assertPublishableMediaItems } from '../../services/media.service.js';
import { AppError } from '../../utils/AppError.js';
import {
  DESTINATION_STATUSES,
  Destination,
  PERMITTED_STATUS_TRANSITIONS,
} from './destination.model.js';
import { buildAccentTolerantPattern, parseSearchQuery } from './destination.search.js';
import { filterPublicMediaItems, sanitizePublicCoverImage } from './mediaItem.schema.js';
import { SavedDestination } from './savedDestination.model.js';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function slugifyName(name) {
  return String(name)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 140);
}

function serializePublicDestination(doc, { summaryOnly = false } = {}) {
  return {
    id: String(doc._id),
    name: doc.name,
    slug: doc.slug,
    shortDescription: doc.shortDescription,
    detailedDescription: doc.detailedDescription,
    country: doc.country,
    countryCode: doc.countryCode || '',
    stateProvince: doc.stateProvince || '',
    cityLocality: doc.cityLocality || '',
    destinationType: doc.destinationType,
    categories: doc.categories || [],
    activityTags: doc.activityTags || [],
    budgetLevel: doc.budgetLevel || '',
    languages: doc.languages || [],
    bestTimeToVisit: doc.bestTimeToVisit || [],
    timeZone: doc.timeZone || '',
    latitude: doc.latitude ?? null,
    longitude: doc.longitude ?? null,
    regionDescription: doc.regionDescription || '',
    indicativeBudget: doc.indicativeBudget || null,
    typicalDurationDays: doc.typicalDurationDays || null,
    knownAttractions: doc.knownAttractions || [],
    travelTips: doc.travelTips || [],
    accessibilityInfo: doc.accessibilityInfo || null,
    climateInfo: doc.climateInfo || null,
    coverImage: sanitizePublicCoverImage(doc.coverImage),
    gallery: summaryOnly ? [] : filterPublicMediaItems(doc.gallery),
    featured: Boolean(doc.featured),
    provenance: {
      classification: doc.provenance?.classification || 'ADMIN_ENTERED',
      sourceName: doc.provenance?.sourceName || '',
      sourceUrl: doc.provenance?.sourceUrl || '',
      lastReviewedAt: doc.provenance?.lastReviewedAt || null,
    },
    publishedAt: doc.publishedAt,
  };
}

function serializeAdminDestination(doc) {
  return {
    ...serializePublicDestination(doc),
    coverImage: doc.coverImage || null,
    gallery: doc.gallery || [],
    status: doc.status,
    rejectionReason: doc.rejectionReason || '',
    provenance: doc.provenance || {},
    createdBy: doc.createdBy ? String(doc.createdBy) : null,
    updatedBy: doc.updatedBy ? String(doc.updatedBy) : null,
    publishedBy: doc.publishedBy ? String(doc.publishedBy) : null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function buildPublicDiscoveryFilter(query, parsedSearch = parseSearchQuery(query.q)) {
  const filter = { status: DESTINATION_STATUSES.PUBLISHED };

  if (parsedSearch.mode === 'NO_VALID_TOKENS') {
    filter._id = { $in: [] };
  } else if (parsedSearch.mode === 'FILTER' || parsedSearch.mode === 'STOPWORD_ONLY') {
    const tokenCond =
      parsedSearch.tokens.length === 1
        ? { searchTokens: parsedSearch.tokens[0] }
        : { searchTokens: { $all: parsedSearch.tokens } };

    const fallbackEnabled = getEnv().search?.fallbackEnabled !== false;
    if (fallbackEnabled) {
      const unmigratedCond = {
        $or: [
          { searchTokens: { $exists: false } },
          { searchTokens: null },
          { searchTokens: { $size: 0 } },
        ],
      };
      const legacyAnd = parsedSearch.tokens.map((token) => {
        const pattern = new RegExp(buildAccentTolerantPattern(token), 'iu');
        return {
          $or: [
            { name: pattern },
            { cityLocality: pattern },
            { stateProvince: pattern },
            { country: pattern },
            { categories: pattern },
            { 'knownAttractions.name': pattern },
            { shortDescription: pattern },
          ],
        };
      });

      filter.$and = [
        ...(filter.$and || []),
        {
          $or: [tokenCond, { $and: [unmigratedCond, ...legacyAnd] }],
        },
      ];
    } else {
      Object.assign(filter, tokenCond);
    }
  }

  if (query.country) {
    filter.country = new RegExp(`^${escapeRegex(query.country)}$`, 'i');
  }

  if (query.state) {
    filter.stateProvince = new RegExp(`^${escapeRegex(query.state)}$`, 'i');
  }

  if (query.type) {
    filter.destinationType = query.type;
  }

  if (query.category) {
    filter.categories = query.category;
  }

  if (query.bestTime) {
    filter.bestTimeToVisit = new RegExp(escapeRegex(query.bestTime), 'i');
  }

  if (typeof query.maxBudget === 'number') {
    filter['indicativeBudget.minPerDay'] = {
      $ne: null,
      $lte: query.maxBudget,
    };
  }

  if (typeof query.minBudget === 'number') {
    filter['indicativeBudget.maxPerDay'] = {
      $ne: null,
      $gte: query.minBudget,
    };
  }

  if (typeof query.nearLat === 'number' && typeof query.nearLng === 'number') {
    const radiusRadians = query.radiusKm / 6378.1;
    filter.location = {
      $geoWithin: {
        $centerSphere: [[query.nearLng, query.nearLat], radiusRadians],
      },
    };
  }

  return filter;
}

function buildRelevancePipeline({ filter, parsedSearch, skip, limit }) {
  const phrasePattern = parsedSearch.tokens
    .map((t) => buildAccentTolerantPattern(t))
    .join('[\\s\\p{P}]+');

  const termPatterns = parsedSearch.tokens.map((t) => buildAccentTolerantPattern(t));

  const regexMatch = (field, pattern) => ({
    $regexMatch: { input: { $ifNull: [`$${field}`, ''] }, regex: pattern, options: 'iu' },
  });

  const arrayAnyRegexMatch = (exprArray, pattern) => ({
    $gt: [
      {
        $size: {
          $filter: {
            input: exprArray,
            as: 'el',
            cond: { $regexMatch: { input: { $ifNull: ['$$el', ''] }, regex: pattern, options: 'iu' } },
          },
        },
      },
      0,
    ],
  });

  const nameTermConds = termPatterns.map((p) => regexMatch('name', p));
  const scoreTerms = [
    // Exact normalized name match: +100
    { $cond: [regexMatch('name', `^${phrasePattern}$`), 100, 0] },
    // Name starts with normalized query phrase: +60
    { $cond: [regexMatch('name', `^${phrasePattern}`), 60, 0] },
    // All query terms present in name: +35
    { $cond: [nameTermConds.length === 1 ? nameTermConds[0] : { $and: nameTermConds }, 35, 0] },
    // Featured tie-breaker boost: +2
    { $cond: [{ $eq: ['$featured', true] }, 2, 0] },
  ];

  for (const p of termPatterns) {
    // Additional name-token match: +15 per term
    scoreTerms.push({ $cond: [regexMatch('name', p), 15, 0] });
    // City/state/country match: +12 per term
    scoreTerms.push({
      $cond: [
        {
          $or: [
            regexMatch('cityLocality', p),
            regexMatch('stateProvince', p),
            regexMatch('country', p),
          ],
        },
        12,
        0,
      ],
    });
    // Category / knownAttractions.name match: +8 per term
    scoreTerms.push({
      $cond: [
        {
          $or: [
            arrayAnyRegexMatch({ $ifNull: ['$categories', []] }, p),
            arrayAnyRegexMatch(
              {
                $map: {
                  input: { $ifNull: ['$knownAttractions', []] },
                  as: 'attr',
                  in: '$$attr.name',
                },
              },
              p
            ),
          ],
        },
        8,
        0,
      ],
    });
    // Short description match: +3 per term
    scoreTerms.push({ $cond: [regexMatch('shortDescription', p), 3, 0] });
  }

  return [
    { $match: filter },
    { $addFields: { _relevanceScore: { $add: scoreTerms } } },
    { $sort: { _relevanceScore: -1, featured: -1, publishedAt: -1, name: 1, _id: 1 } },
    { $skip: skip },
    { $limit: limit },
  ];
}

export async function listPublicDestinations(query) {
  const parsedSearch = parseSearchQuery(query.q);
  const filter = buildPublicDiscoveryFilter(query, parsedSearch);
  const sortMap = {
    featured: { featured: -1, publishedAt: -1, name: 1, _id: 1 },
    newest: { publishedAt: -1, createdAt: -1, _id: 1 },
    name_asc: { name: 1, _id: 1 },
  };
  const skip = (query.page - 1) * query.limit;

  let docsPromise;
  if (query.sort === 'budget_asc') {
    docsPromise = Destination.aggregate([
      { $match: filter },
      {
        $addFields: {
          _hasBudget: {
            $cond: [
              {
                $and: [
                  { $ne: ['$indicativeBudget.minPerDay', null] },
                  { $gte: ['$indicativeBudget.minPerDay', 0] },
                ],
              },
              0,
              1,
            ],
          },
          _sortBudget: {
            $ifNull: ['$indicativeBudget.minPerDay', Number.MAX_SAFE_INTEGER],
          },
        },
      },
      { $sort: { _hasBudget: 1, _sortBudget: 1, name: 1, _id: 1 } },
      { $skip: skip },
      { $limit: query.limit },
    ]);
  } else if (query.sort === 'relevance' && parsedSearch.tokens.length > 0) {
    docsPromise = Destination.aggregate(
      buildRelevancePipeline({ filter, parsedSearch, skip, limit: query.limit })
    );
  } else {
    docsPromise = Destination.find(filter)
      .select('-gallery')
      .sort(sortMap[query.sort] || sortMap.featured)
      .skip(skip)
      .limit(query.limit)
      .lean();
  }

  const [docs, total, distinctCountries] = await Promise.all([
    docsPromise,
    Destination.countDocuments(filter),
    Destination.distinct('country', { status: DESTINATION_STATUSES.PUBLISHED }),
  ]);

  return {
    items: docs.map((d) => serializePublicDestination(d, { summaryOnly: true })),
    facets: {
      countries: distinctCountries.filter(Boolean).sort(),
    },
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getPublicDestinationBySlug(slug) {
  const doc = await Destination.findOne({
    slug: String(slug).toLowerCase(),
    status: DESTINATION_STATUSES.PUBLISHED,
  }).lean();

  if (!doc) {
    throw new AppError(404, 'DESTINATION_NOT_FOUND', 'Destination not found');
  }

  // Related destinations based on meaningful shared attributes (same country or shared categories)
  const relatedOr = [];
  if (doc.country) relatedOr.push({ country: doc.country });
  if (Array.isArray(doc.categories) && doc.categories.length > 0) {
    relatedOr.push({ categories: { $in: doc.categories } });
  }

  const relatedDocs =
    relatedOr.length > 0
      ? await Destination.find({
          _id: { $ne: doc._id },
          status: DESTINATION_STATUSES.PUBLISHED,
          $or: relatedOr,
        })
          .sort({ featured: -1, publishedAt: -1 })
          .limit(3)
          .lean()
      : [];

  return {
    destination: serializePublicDestination(doc),
    related: relatedDocs.map(serializePublicDestination),
  };
}

// =========================================================================
// Saved Destinations (Authenticated Customer, strictly scoped to req.user.id)
// =========================================================================

export async function listSavedDestinations({ userId, page = 1, limit = 20 }) {
  const skip = (page - 1) * limit;
  const ownerObjectId = new mongoose.Types.ObjectId(String(userId));

  const [agg] = await SavedDestination.aggregate([
    { $match: { userId: ownerObjectId } },
    {
      $lookup: {
        from: Destination.collection.name,
        localField: 'destinationId',
        foreignField: '_id',
        as: 'dest',
      },
    },
    { $unwind: '$dest' },
    { $match: { 'dest.status': DESTINATION_STATUSES.PUBLISHED } },
    { $sort: { createdAt: -1, _id: -1 } },
    {
      $facet: {
        items: [{ $skip: skip }, { $limit: limit }],
        totalCount: [{ $count: 'count' }],
      },
    },
  ]);

  const rows = agg?.items || [];
  const total = agg?.totalCount?.[0]?.count || 0;

  const items = rows.map((rec) => ({
    savedId: String(rec._id),
    savedAt: rec.createdAt,
    destination: serializePublicDestination(rec.dest),
  }));

  return {
    items,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function saveDestinationForUser({ userId, destinationId }) {
  const destination = await Destination.findOne({
    _id: destinationId,
    status: DESTINATION_STATUSES.PUBLISHED,
  }).lean();

  if (!destination) {
    throw new AppError(
      404,
      'DESTINATION_NOT_FOUND',
      'Published destination not found'
    );
  }

  const existing = await SavedDestination.findOne({ userId, destinationId }).lean();
  if (existing) {
    throw new AppError(
      409,
      'DESTINATION_ALREADY_SAVED',
      'Destination is already in your saved list'
    );
  }

  const saved = await SavedDestination.create({ userId, destinationId });
  return {
    savedId: String(saved._id),
    savedAt: saved.createdAt,
    destination: serializePublicDestination(destination),
  };
}

export async function removeSavedDestinationForUser({ userId, destinationId }) {
  const deleted = await SavedDestination.findOneAndDelete({
    userId,
    destinationId,
  });

  if (!deleted) {
    throw new AppError(
      404,
      'SAVED_DESTINATION_NOT_FOUND',
      'Saved destination record was not found for your account'
    );
  }
}

export async function getSavedDestinationStatus({ userId, destinationId }) {
  const exists = await SavedDestination.exists({ userId, destinationId });
  return { saved: Boolean(exists) };
}

// =========================================================================
// Admin Destination Management & Lifecycle Governance
// =========================================================================

export async function listAdminDestinations({
  page = 1,
  limit = 20,
  status,
  q,
  country,
}) {
  const filter = {};
  if (status) filter.status = status;
  if (country) filter.country = new RegExp(`^${escapeRegex(country)}$`, 'i');
  if (q) {
    const safePattern = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ name: safePattern }, { slug: safePattern }, { country: safePattern }];
  }

  const skip = (page - 1) * limit;

  const [docs, total] = await Promise.all([
    Destination.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).lean(),
    Destination.countDocuments(filter),
  ]);

  return {
    items: docs.map(serializeAdminDestination),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getAdminDestinationById(id) {
  const doc = await Destination.findById(id).lean();
  if (!doc) {
    throw new AppError(404, 'DESTINATION_NOT_FOUND', 'Destination not found');
  }
  return serializeAdminDestination(doc);
}

export async function createDestination({ payload, actorId, actorRole, requestId }) {
  const slug = payload.slug || slugifyName(payload.name);
  if (!slug) {
    throw new AppError(400, 'INVALID_SLUG', 'Unable to derive a valid destination slug');
  }

  const duplicate = await Destination.exists({ slug });
  if (duplicate) {
    throw new AppError(
      409,
      'DUPLICATE_SLUG',
      `A destination with slug '${slug}' already exists`
    );
  }

  const resolvedMedia = await resolveVerifiedMedia({
    coverImage: payload.coverImage,
    gallery: payload.gallery,
  });

  const doc = await Destination.create({
    ...payload,
    slug,
    coverImage: resolvedMedia.coverImage ?? null,
    gallery: resolvedMedia.gallery ?? [],
    indicativeBudget: payload.indicativeBudget
      ? { ...payload.indicativeBudget, isEstimate: true }
      : undefined,
    status: payload.status || DESTINATION_STATUSES.DRAFT,
    createdBy: actorId,
    updatedBy: actorId,
  });

  if (doc.status === DESTINATION_STATUSES.PUBLISHED) {
    invalidateAllRecommendationCaches();
    await syncDestinationAndChildrenKnowledge(doc._id);
  }

  await recordAuditLog({
    actorId,
    actorRole,
    action: AUDIT_ACTIONS.DESTINATION_CREATED,
    entityType: AUDIT_ENTITY_TYPES.DESTINATION,
    entityId: String(doc._id),
    changedFields: ['name', 'slug', 'status'],
    metadata: { slug: doc.slug, status: doc.status },
    requestId,
  });

  return serializeAdminDestination(doc.toObject());
}

const RECOMMENDATION_RELEVANT_FIELDS = new Set([
  'name',
  'slug',
  'shortDescription',
  'country',
  'stateProvince',
  'cityLocality',
  'destinationType',
  'categories',
  'languages',
  'bestTimeToVisit',
  'latitude',
  'longitude',
  'indicativeBudget',
  'typicalDurationDays',
  'climateInfo',
  'coverImage',
  'featured',
  'status',
  'provenance',
]);

export async function updateDestination({ id, payload, actorId, actorRole, requestId }) {
  const doc = await Destination.findById(id);
  if (!doc) {
    throw new AppError(404, 'DESTINATION_NOT_FOUND', 'Destination not found');
  }
  const previousStatus = doc.status;

  if (payload.slug && payload.slug !== doc.slug) {
    const duplicate = await Destination.exists({ slug: payload.slug, _id: { $ne: id } });
    if (duplicate) {
      throw new AppError(
        409,
        'DUPLICATE_SLUG',
        `A destination with slug '${payload.slug}' already exists`
      );
    }
  }

  if (payload.coverImage !== undefined || payload.gallery !== undefined) {
    const resolvedMedia = await resolveVerifiedMedia({
      coverImage: payload.coverImage,
      gallery: payload.gallery,
    });
    if (resolvedMedia.coverImage !== undefined) {
      doc.coverImage = resolvedMedia.coverImage;
    }
    if (resolvedMedia.gallery !== undefined) {
      doc.gallery = resolvedMedia.gallery;
    }
  }

  const changedFields = Object.keys(payload);
  for (const [key, value] of Object.entries(payload)) {
    if (key === 'coverImage' || key === 'gallery') continue;
    if (key === 'indicativeBudget' && value) {
      doc.indicativeBudget = { ...value, isEstimate: true };
    } else if (key === 'provenance' && value) {
      doc.provenance = {
        ...doc.provenance?.toObject?.(),
        ...value,
        lastReviewedAt: new Date(),
      };
    } else {
      doc[key] = value;
    }
  }

  doc.updatedBy = actorId;
  await doc.save();

  const touchesRecommendations = changedFields.some((f) => RECOMMENDATION_RELEVANT_FIELDS.has(f));
  if (
    previousStatus === DESTINATION_STATUSES.PUBLISHED ||
    doc.status === DESTINATION_STATUSES.PUBLISHED
  ) {
    if (touchesRecommendations) {
      invalidateAllRecommendationCaches();
    }
    await syncDestinationAndChildrenKnowledge(doc._id);
  }

  await recordAuditLog({
    actorId,
    actorRole,
    action: AUDIT_ACTIONS.DESTINATION_UPDATED,
    entityType: AUDIT_ENTITY_TYPES.DESTINATION,
    entityId: String(doc._id),
    changedFields,
    metadata: { slug: doc.slug },
    requestId,
  });

  return serializeAdminDestination(doc.toObject());
}

function assertTransitionAllowed(currentStatus, targetStatus) {
  const allowed = PERMITTED_STATUS_TRANSITIONS[currentStatus] || [];
  if (!allowed.includes(targetStatus)) {
    throw new AppError(
      400,
      'INVALID_STATUS_TRANSITION',
      `Cannot transition destination from ${currentStatus} to ${targetStatus}`
    );
  }
}

export async function publishDestination({ id, actorId, actorRole, requestId }) {
  const doc = await Destination.findById(id);
  if (!doc) {
    throw new AppError(404, 'DESTINATION_NOT_FOUND', 'Destination not found');
  }

  assertTransitionAllowed(doc.status, DESTINATION_STATUSES.PUBLISHED);

  await assertPublishableMediaItems(
    [doc.coverImage, ...(doc.gallery || [])],
    `destination "${doc.name}"`
  );

  doc.status = DESTINATION_STATUSES.PUBLISHED;
  doc.rejectionReason = '';
  doc.publishedBy = actorId;
  doc.publishedAt = doc.publishedAt || new Date();
  doc.updatedBy = actorId;
  if (doc.provenance) {
    doc.provenance.lastReviewedAt = new Date();
  }
  await doc.save();
  invalidateAllRecommendationCaches();
  await syncDestinationAndChildrenKnowledge(doc._id);

  await recordAuditLog({
    actorId,
    actorRole,
    action: AUDIT_ACTIONS.DESTINATION_PUBLISHED,
    entityType: AUDIT_ENTITY_TYPES.DESTINATION,
    entityId: String(doc._id),
    changedFields: ['status', 'publishedAt'],
    metadata: { slug: doc.slug },
    requestId,
  });

  return serializeAdminDestination(doc.toObject());
}

export async function rejectDestination({ id, reason, actorId, actorRole, requestId }) {
  const doc = await Destination.findById(id);
  if (!doc) {
    throw new AppError(404, 'DESTINATION_NOT_FOUND', 'Destination not found');
  }

  assertTransitionAllowed(doc.status, DESTINATION_STATUSES.REJECTED);

  doc.status = DESTINATION_STATUSES.REJECTED;
  doc.rejectionReason = reason;
  doc.updatedBy = actorId;
  if (doc.provenance) {
    doc.provenance.lastReviewedAt = new Date();
  }
  await doc.save();
  invalidateAllRecommendationCaches();
  await syncDestinationAndChildrenKnowledge(doc._id);

  await recordAuditLog({
    actorId,
    actorRole,
    action: AUDIT_ACTIONS.DESTINATION_REJECTED,
    entityType: AUDIT_ENTITY_TYPES.DESTINATION,
    entityId: String(doc._id),
    changedFields: ['status', 'rejectionReason'],
    metadata: { slug: doc.slug, reason },
    requestId,
  });

  return serializeAdminDestination(doc.toObject());
}

export async function archiveDestination({ id, actorId, actorRole, requestId }) {
  const doc = await Destination.findById(id);
  if (!doc) {
    throw new AppError(404, 'DESTINATION_NOT_FOUND', 'Destination not found');
  }

  assertTransitionAllowed(doc.status, DESTINATION_STATUSES.ARCHIVED);

  doc.status = DESTINATION_STATUSES.ARCHIVED;
  doc.updatedBy = actorId;
  await doc.save();
  invalidateAllRecommendationCaches();
  await syncDestinationAndChildrenKnowledge(doc._id);

  await recordAuditLog({
    actorId,
    actorRole,
    action: AUDIT_ACTIONS.DESTINATION_ARCHIVED,
    entityType: AUDIT_ENTITY_TYPES.DESTINATION,
    entityId: String(doc._id),
    changedFields: ['status'],
    metadata: { slug: doc.slug },
    requestId,
  });

  return serializeAdminDestination(doc.toObject());
}

/**
 * Prefers archival when a destination was ever published or referenced by saved records.
 * Only unreferenced DRAFT or REJECTED destinations are permanently deleted.
 */
export async function deleteOrArchiveDestination({ id, actorId, actorRole, requestId }) {
  const doc = await Destination.findById(id);
  if (!doc) {
    throw new AppError(404, 'DESTINATION_NOT_FOUND', 'Destination not found');
  }

  const hasSavedRefs = await SavedDestination.exists({ destinationId: id });
  const wasPublished = Boolean(doc.publishedAt) || doc.status === DESTINATION_STATUSES.PUBLISHED;

  if (wasPublished || hasSavedRefs) {
    if (doc.status !== DESTINATION_STATUSES.ARCHIVED) {
      doc.status = DESTINATION_STATUSES.ARCHIVED;
      doc.updatedBy = actorId;
      await doc.save();
      invalidateAllRecommendationCaches();
      await syncDestinationAndChildrenKnowledge(doc._id);

      await recordAuditLog({
        actorId,
        actorRole,
        action: AUDIT_ACTIONS.DESTINATION_ARCHIVED,
        entityType: AUDIT_ENTITY_TYPES.DESTINATION,
        entityId: String(doc._id),
        changedFields: ['status'],
        metadata: { slug: doc.slug, reason: 'Archived instead of hard delete due to publish history or references' },
        requestId,
      });
    }

    return {
      outcome: 'archived',
      destination: serializeAdminDestination(doc.toObject()),
    };
  }

  await Destination.deleteOne({ _id: id });
  invalidateAllRecommendationCaches();
  await syncDestinationAndChildrenKnowledge(id);

  await recordAuditLog({
    actorId,
    actorRole,
    action: AUDIT_ACTIONS.DESTINATION_DELETED,
    entityType: AUDIT_ENTITY_TYPES.DESTINATION,
    entityId: String(id),
    changedFields: ['deleted'],
    metadata: { slug: doc.slug },
    requestId,
  });

  return { outcome: 'deleted', destination: null };
}
