import crypto from 'node:crypto';
import {
  Destination,
  DESTINATION_STATUSES,
} from '../destinations/destination.model.js';
import { Activity } from '../travelData/models/activity.model.js';
import { Attraction } from '../travelData/models/attraction.model.js';
import { DestinationBudget } from '../travelData/models/destinationBudget.model.js';
import { KNOWLEDGE_PUBLICATION_STATUSES } from '../travelData/models/provenance.schema.js';
import { SampleItinerary } from '../travelData/models/sampleItinerary.model.js';
import { TravelGuide } from '../travelData/models/travelGuide.model.js';
import { scanForPromptInjection } from './ai.guardrails.service.js';
import {
  AIKnowledgeChunk,
  KNOWLEDGE_ACCESS_SCOPES,
  KNOWLEDGE_SOURCE_TYPES,
} from './ai.knowledgeChunk.model.js';

const EMBEDDING_DIM = 256;
const RETRIEVAL_CACHE_TTL_MS = 2 * 60 * 1000;
const retrievalCache = new Map();
const MANAGED_KNOWLEDGE_PREFIXES = ['dest_', 'attr_', 'act_', 'guide_', 'budget_', 'itin_'];

export function invalidateKnowledgeRetrievalCache() {
  retrievalCache.clear();
}

/**
 * Normalizes raw text, strips control/HTML noise, and splits into overlapping chunks.
 */
export function cleanAndChunkText(rawText, { chunkSize = 550, overlap = 90 } = {}) {
  const cleaned = String(rawText || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return [];
  if (cleaned.length <= chunkSize) return [cleaned];

  const chunks = [];
  let start = 0;
  while (start < cleaned.length) {
    const end = Math.min(cleaned.length, start + chunkSize);
    chunks.push(cleaned.slice(start, end).trim());
    if (end >= cleaned.length) break;
    start = Math.max(0, end - overlap);
  }
  return chunks;
}

/**
 * Generates deterministic L2-normalized hashed n-gram embedding for local vector similarity.
 */
export function computeDeterministicEmbedding(text) {
  const vec = new Float64Array(EMBEDDING_DIM);
  const tokens = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  if (tokens.length === 0) return Array.from(vec);

  for (const tok of tokens) {
    addTokenToVec(vec, tok, 1.0);
    if (tok.length >= 4) {
      for (let i = 0; i <= tok.length - 3; i += 1) {
        addTokenToVec(vec, tok.slice(i, i + 3), 0.35);
      }
    }
  }

  let norm = 0;
  for (let i = 0; i < EMBEDDING_DIM; i += 1) {
    norm += vec[i] * vec[i];
  }
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < EMBEDDING_DIM; i += 1) {
      vec[i] = Number((vec[i] / norm).toFixed(6));
    }
  }
  return Array.from(vec);
}

function addTokenToVec(vec, token, weight) {
  const hash = crypto.createHash('md5').update(token).digest();
  const idx = hash.readUInt16BE(0) % EMBEDDING_DIM;
  const sign = hash[2] % 2 === 0 ? 1 : -1;
  vec[idx] += sign * weight;
}

export function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) {
    return 0;
  }
  let dot = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += (a[i] || 0) * (b[i] || 0);
  }
  return dot;
}

/**
 * Ingests or updates a knowledge document idempotently, removing stale chunks.
 */
export async function ingestKnowledgeDocument({
  documentId,
  source,
  sourceType = KNOWLEDGE_SOURCE_TYPES.PLATFORM_DOC,
  title,
  category = 'GENERAL',
  destinationId = null,
  entityType = 'PlatformDoc',
  entityId = null,
  verificationStatus = '',
  isEstimate = false,
  lastVerifiedAt = null,
  rawText,
  version = 1,
  accessScope = KNOWLEDGE_ACCESS_SCOPES.PUBLIC,
  provenance = { ingestedBy: 'system', origin: 'wanderwise' },
}) {
  const chunks = cleanAndChunkText(rawText);
  if (chunks.length === 0) return { documentId, indexedChunks: 0 };

  for (let i = 0; i < chunks.length; i += 1) {
    const content = chunks[i];
    const chunkHash = crypto
      .createHash('sha256')
      .update(`${title}:${sourceType}:${verificationStatus}:${isEstimate}:${content}`)
      .digest('hex');

    const existing = await AIKnowledgeChunk.findOne({ documentId, chunkIndex: i }).lean();
    if (existing && existing.chunkHash === chunkHash && existing.version === version) {
      continue;
    }

    const embedding = computeDeterministicEmbedding(`${title} ${category} ${content}`);
    await AIKnowledgeChunk.findOneAndUpdate(
      { documentId, chunkIndex: i },
      {
        $set: {
          documentId,
          chunkIndex: i,
          chunkHash,
          source,
          sourceType,
          title,
          category: String(category || 'GENERAL').toUpperCase(),
          destinationId: destinationId || null,
          entityType,
          entityId: entityId ? String(entityId) : null,
          verificationStatus: verificationStatus || '',
          isEstimate: Boolean(isEstimate),
          lastVerifiedAt: lastVerifiedAt || null,
          content,
          embedding,
          embeddingModel: 'hashed_ngram_v1',
          version,
          accessScope,
          provenance,
        },
      },
      { upsert: true, new: true }
    );
  }

  await AIKnowledgeChunk.deleteMany({ documentId, chunkIndex: { $gte: chunks.length } });
  invalidateKnowledgeRetrievalCache();
  return { documentId, indexedChunks: chunks.length };
}

export async function removeKnowledgeDocument(documentId) {
  const res = await AIKnowledgeChunk.deleteMany({ documentId });
  invalidateKnowledgeRetrievalCache();
  return { deletedCount: res.deletedCount || 0 };
}

export async function removeKnowledgeByDestination(destinationId) {
  if (!destinationId) return { deletedCount: 0 };
  const res = await AIKnowledgeChunk.deleteMany({ destinationId });
  invalidateKnowledgeRetrievalCache();
  return { deletedCount: res.deletedCount || 0 };
}

const PLATFORM_KNOWLEDGE_DOCS = [
  {
    documentId: 'doc_platform_overview',
    source: 'Wanderwise Platform Guide',
    sourceType: KNOWLEDGE_SOURCE_TYPES.PLATFORM_DOC,
    title: 'Wanderwise Capabilities & Planning Flow',
    category: 'PLATFORM',
    entityType: 'PlatformDoc',
    rawText:
      'Wanderwise is a modular travel planning platform supporting published destination discovery, India-first travel knowledge, personalized recommendations, multi-day trip itineraries, multi-stop route optimization, travel feasibility validation, expense splitting, settlements, and verified marketplace inquiries and non-binding booking requests. Wanderwise does not process automatic payments, bank transfers, or live flight or hotel reservations.',
  },
  {
    documentId: 'doc_platform_policies',
    source: 'Wanderwise Safety & Confirmation Policy',
    sourceType: KNOWLEDGE_SOURCE_TYPES.POLICY,
    title: 'Action Confirmation & Data Integrity Policy',
    category: 'POLICY',
    entityType: 'PlatformDoc',
    rawText:
      'Any write operation that creates or modifies trips, itineraries, or saved places requires explicit user confirmation before execution. Private user trips, expenses, and conversations are strictly isolated per authenticated user and trip membership role (OWNER, EDITOR, VIEWER). Destination budgets are planning estimates (isEstimate=true), never guaranteed commercial quotes. External weather or routing metrics clearly disclose their provider and freshness.',
  },
];

function buildDestinationDocument(dest) {
  const locationLabel = [dest.cityLocality, dest.stateProvince, dest.country]
    .filter(Boolean)
    .join(', ');
  const climateSummary = [dest.climateInfo?.summary, dest.climateInfo?.seasonalNotes]
    .filter(Boolean)
    .join(' ');
  const budgetText =
    dest.indicativeBudget?.maxPerDay || dest.indicativeBudget?.minPerDay
      ? `Indicative daily budget (planning estimate, not a live quote): ${dest.indicativeBudget.currency || 'USD'} ${dest.indicativeBudget.minPerDay ?? 0}-${dest.indicativeBudget.maxPerDay ?? dest.indicativeBudget.minPerDay} per day.`
      : '';
  const durationText = dest.typicalDurationDays?.max
    ? `Typical duration: ${dest.typicalDurationDays.min || 1}-${dest.typicalDurationDays.max} days.`
    : '';
  const highlightsText = dest.knownAttractions?.length
    ? `Highlights: ${dest.knownAttractions.map((a) => (a.summary ? `${a.name} (${a.summary})` : a.name)).join('; ')}.`
    : '';

  const textParts = [
    `${dest.name} (${locationLabel || dest.country || 'Destination'})${dest.countryCode ? ` [${dest.countryCode}]` : ''}.`,
    dest.destinationType ? `Type: ${dest.destinationType}.` : '',
    dest.shortDescription || '',
    dest.detailedDescription || '',
    dest.categories?.length ? `Categories: ${dest.categories.join(', ')}.` : '',
    dest.activityTags?.length ? `Activities: ${dest.activityTags.join(', ')}.` : '',
    dest.budgetLevel ? `Budget tier: ${dest.budgetLevel}.` : '',
    dest.bestTimeToVisit?.length ? `Best time to visit: ${dest.bestTimeToVisit.join(', ')}.` : '',
    climateSummary ? `Climate: ${climateSummary}.` : '',
    dest.accessibilityInfo?.summary ? `Accessibility: ${dest.accessibilityInfo.summary}.` : '',
    dest.travelTips?.length ? `Travel tips: ${dest.travelTips.join(' ')}.` : '',
    highlightsText,
    durationText,
    budgetText,
  ]
    .filter(Boolean)
    .join(' ');

  return {
    documentId: `dest_${String(dest._id)}`,
    source: `Wanderwise Destination Knowledge: ${dest.name}`,
    sourceType: KNOWLEDGE_SOURCE_TYPES.DESTINATION_GUIDE,
    title: `${dest.name} Destination Overview`,
    category: dest.categories?.[0] || 'DESTINATION',
    destinationId: dest._id,
    entityType: 'Destination',
    entityId: String(dest._id),
    verificationStatus: dest.provenance?.classification || 'ADMIN_ENTERED',
    isEstimate: Boolean(dest.indicativeBudget?.isEstimate),
    lastVerifiedAt: dest.provenance?.lastReviewedAt || dest.publishedAt || null,
    rawText: textParts,
    version: 2,
    accessScope: KNOWLEDGE_ACCESS_SCOPES.PUBLIC,
    provenance: {
      ingestedBy: 'rag_sync',
      origin: dest.provenance?.sourceName || 'published_destinations',
    },
  };
}

function buildAttractionDocument(attr, dest) {
  const loc = [dest?.name, dest?.stateProvince, dest?.country].filter(Boolean).join(', ');
  const textParts = [
    `${attr.name}${loc ? ` in ${loc}` : ''} (${attr.category} attraction).`,
    attr.shortDescription || '',
    attr.description || '',
    attr.activityTags?.length ? `Activity tags: ${attr.activityTags.join(', ')}.` : '',
    attr.address ? `Location address: ${attr.address}.` : '',
    attr.recommendedVisitDuration ? `Recommended visit duration: ${attr.recommendedVisitDuration}.` : '',
    attr.recommendedSeasons?.length ? `Recommended seasons: ${attr.recommendedSeasons.join(', ')}.` : '',
    attr.accessibilityInformation ? `Accessibility: ${attr.accessibilityInformation}.` : '',
    attr.visitorPreparationTips?.length ? `Preparation tips: ${attr.visitorPreparationTips.join(' ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ');

  return {
    documentId: `attr_${String(attr._id)}`,
    source: `Wanderwise Attraction Guide: ${attr.name}${dest?.name ? ` (${dest.name})` : ''}`,
    sourceType: KNOWLEDGE_SOURCE_TYPES.ATTRACTION,
    title: `${attr.name}${dest?.name ? ` — ${dest.name}` : ''}`,
    category: attr.category || 'ATTRACTION',
    destinationId: attr.destinationId,
    entityType: 'Attraction',
    entityId: String(attr._id),
    verificationStatus: attr.sourceMetadata?.verificationStatus || 'UNVERIFIED',
    isEstimate: false,
    lastVerifiedAt: attr.sourceMetadata?.lastVerifiedAt || attr.publishedAt || null,
    rawText: textParts,
    version: 2,
    accessScope: KNOWLEDGE_ACCESS_SCOPES.PUBLIC,
    provenance: {
      ingestedBy: 'rag_sync',
      origin: attr.sourceMetadata?.sourceName || 'published_attractions',
    },
  };
}

function buildActivityDocument(activity) {
  return {
    documentId: `act_${String(activity._id)}`,
    source: `Wanderwise Activity Taxonomy: ${activity.name}`,
    sourceType: KNOWLEDGE_SOURCE_TYPES.ACTIVITY,
    title: `Activity: ${activity.name} (${activity.key})`,
    category: activity.category || 'ACTIVITY',
    destinationId: null,
    entityType: 'Activity',
    entityId: String(activity._id),
    verificationStatus: 'VERIFIED',
    isEstimate: false,
    rawText: `Activity ${activity.name} (key: ${activity.key}, category: ${activity.category}). ${activity.description || ''}`,
    version: 2,
    accessScope: KNOWLEDGE_ACCESS_SCOPES.PUBLIC,
    provenance: { ingestedBy: 'rag_sync', origin: 'active_activities' },
  };
}

function buildGuideDocument(guide, dest) {
  const textParts = [
    `${guide.title}${dest?.name ? ` for ${dest.name}` : ''} [${guide.category}].`,
    guide.content || '',
    guide.preparationTips?.length ? `Preparation tips: ${guide.preparationTips.join(' ')}.` : '',
    guide.localTravelInformation ? `Local transportation: ${guide.localTravelInformation}.` : '',
    guide.safetyInformation ? `Safety information: ${guide.safetyInformation}.` : '',
    guide.accessibilityInformation ? `Accessibility: ${guide.accessibilityInformation}.` : '',
    guide.seasonalInformation ? `Seasonal notes: ${guide.seasonalInformation}.` : '',
  ]
    .filter(Boolean)
    .join(' ');

  return {
    documentId: `guide_${String(guide._id)}`,
    source: `Wanderwise Travel Guide: ${guide.title}`,
    sourceType: KNOWLEDGE_SOURCE_TYPES.TRAVEL_GUIDE,
    title: guide.title,
    category: guide.category || 'TRAVEL_GUIDE',
    destinationId: guide.destinationId,
    entityType: 'TravelGuide',
    entityId: String(guide._id),
    verificationStatus: guide.sourceMetadata?.verificationStatus || 'UNVERIFIED',
    isEstimate: false,
    lastVerifiedAt: guide.lastVerifiedAt || guide.sourceMetadata?.lastVerifiedAt || guide.publishedAt || null,
    rawText: textParts,
    version: 2,
    accessScope: KNOWLEDGE_ACCESS_SCOPES.PUBLIC,
    provenance: {
      ingestedBy: 'rag_sync',
      origin: guide.sourceMetadata?.sourceName || 'published_travel_guides',
    },
  };
}

function buildBudgetDocument(budget, dest) {
  const destLabel = dest?.name || 'Destination';
  const textParts = [
    `Planning budget estimate (indicative, not a live quote) for ${destLabel}: ${budget.budgetLevel} level, ${budget.travelerType} traveler.`,
    `Estimated daily total: ${budget.currency} ${budget.dailyTotalEstimate} per day.`,
    `Breakdown: accommodation ${budget.currency} ${budget.accommodationEstimate}, food ${budget.currency} ${budget.foodEstimate}, local transport ${budget.currency} ${budget.localTransportEstimate}, activities ${budget.currency} ${budget.activitiesEstimate}.`,
    `Typical trip duration: ${budget.minimumTripDuration}-${budget.maximumTripDuration} days.`,
    budget.estimationMethod || '',
  ]
    .filter(Boolean)
    .join(' ');

  return {
    documentId: `budget_${String(budget._id)}`,
    source: `Wanderwise Budget Estimate: ${destLabel} (${budget.budgetLevel})`,
    sourceType: KNOWLEDGE_SOURCE_TYPES.DESTINATION_BUDGET,
    title: `${destLabel} ${budget.budgetLevel} Daily Budget (${budget.currency} ${budget.dailyTotalEstimate}/day estimate)`,
    category: budget.budgetLevel || 'BUDGET',
    destinationId: budget.destinationId,
    entityType: 'DestinationBudget',
    entityId: String(budget._id),
    verificationStatus: budget.sourceMetadata?.verificationStatus || 'ESTIMATED',
    isEstimate: true,
    lastVerifiedAt: budget.lastVerifiedAt || budget.sourceMetadata?.lastVerifiedAt || budget.publishedAt || null,
    rawText: textParts,
    version: 2,
    accessScope: KNOWLEDGE_ACCESS_SCOPES.PUBLIC,
    provenance: {
      ingestedBy: 'rag_sync',
      origin: budget.sourceMetadata?.sourceName || 'published_destination_budgets',
    },
  };
}

function buildSampleItineraryDocument(itin, dest) {
  const daysSummary = (itin.days || [])
    .map((d) => {
      const acts = d.activities?.length ? ` Activities: ${d.activities.join(', ')}.` : '';
      const notes = d.travelNotes ? ` Notes: ${d.travelNotes}.` : '';
      return `Day ${d.dayNumber}: ${d.title}. ${d.description || ''}${acts}${notes}`;
    })
    .join(' ');

  const textParts = [
    `${itin.title}${dest?.name ? ` (${dest.name})` : ''} — ${itin.durationDays} days / ${itin.durationNights} nights, ${itin.travelStyle} style, ${itin.budgetLevel} budget level.`,
    itin.description || '',
    itin.activityTags?.length ? `Activity tags: ${itin.activityTags.join(', ')}.` : '',
    daysSummary,
  ]
    .filter(Boolean)
    .join(' ');

  return {
    documentId: `itin_${String(itin._id)}`,
    source: `Wanderwise Sample Itinerary: ${itin.title}`,
    sourceType: KNOWLEDGE_SOURCE_TYPES.SAMPLE_ITINERARY,
    title: itin.title,
    category: itin.travelStyle || 'SAMPLE_ITINERARY',
    destinationId: itin.destinationId,
    entityType: 'SampleItinerary',
    entityId: String(itin._id),
    verificationStatus: itin.sourceMetadata?.verificationStatus || 'UNVERIFIED',
    isEstimate: false,
    lastVerifiedAt: itin.sourceMetadata?.lastVerifiedAt || itin.publishedAt || null,
    rawText: textParts,
    version: 2,
    accessScope: KNOWLEDGE_ACCESS_SCOPES.PUBLIC,
    provenance: {
      ingestedBy: 'rag_sync',
      origin: itin.sourceMetadata?.sourceName || 'published_sample_itineraries',
    },
  };
}

export async function syncActivityKnowledge(activityDocOrId) {
  const doc =
    activityDocOrId && typeof activityDocOrId === 'object' && activityDocOrId.key
      ? activityDocOrId
      : await Activity.findById(activityDocOrId).lean();

  const id = doc?._id || activityDocOrId;
  if (!doc || !doc.isActive) {
    if (id) await removeKnowledgeDocument(`act_${String(id)}`);
    return { synced: false };
  }
  await ingestKnowledgeDocument(buildActivityDocument(doc));
  return { synced: true };
}

export async function syncTravelKnowledgeRecord(entity, recordDocOrId) {
  const configMap = {
    attraction: { Model: Attraction, prefix: 'attr_', build: buildAttractionDocument },
    guide: { Model: TravelGuide, prefix: 'guide_', build: buildGuideDocument },
    budget: { Model: DestinationBudget, prefix: 'budget_', build: buildBudgetDocument },
    'sample-itinerary': { Model: SampleItinerary, prefix: 'itin_', build: buildSampleItineraryDocument },
  };
  const cfg = configMap[entity];
  if (!cfg) return { synced: false };

  const doc =
    recordDocOrId && typeof recordDocOrId === 'object' && recordDocOrId.destinationId
      ? recordDocOrId
      : await cfg.Model.findById(recordDocOrId).lean();

  const id = doc?._id || recordDocOrId;
  const documentId = `${cfg.prefix}${String(id)}`;

  if (!doc || doc.publicationStatus !== KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED) {
    if (id) await removeKnowledgeDocument(documentId);
    return { synced: false };
  }

  const dest = await Destination.findOne({
    _id: doc.destinationId,
    status: DESTINATION_STATUSES.PUBLISHED,
  })
    .select('_id name slug stateProvince country status')
    .lean();

  if (!dest) {
    await removeKnowledgeDocument(documentId);
    return { synced: false };
  }

  await ingestKnowledgeDocument(cfg.build(doc, dest));
  return { synced: true };
}

/**
 * Synchronizes a Destination and its published child travel knowledge records
 * (attractions, guides, budgets, sample itineraries). Removes all chunks if not PUBLISHED.
 */
export async function syncDestinationAndChildrenKnowledge(destId) {
  if (!destId) return { synced: false };
  const dest = await Destination.findById(destId).lean();

  if (!dest || dest.status !== DESTINATION_STATUSES.PUBLISHED) {
    await removeKnowledgeByDestination(destId);
    return { synced: false };
  }

  await ingestKnowledgeDocument(buildDestinationDocument(dest));

  const [attractions, guides, budgets, itineraries] = await Promise.all([
    Attraction.find({ destinationId: dest._id }).lean(),
    TravelGuide.find({ destinationId: dest._id }).lean(),
    DestinationBudget.find({ destinationId: dest._id }).lean(),
    SampleItinerary.find({ destinationId: dest._id }).lean(),
  ]);

  for (const attr of attractions) {
    if (attr.publicationStatus === KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED) {
      await ingestKnowledgeDocument(buildAttractionDocument(attr, dest));
    } else {
      await removeKnowledgeDocument(`attr_${String(attr._id)}`);
    }
  }
  for (const guide of guides) {
    if (guide.publicationStatus === KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED) {
      await ingestKnowledgeDocument(buildGuideDocument(guide, dest));
    } else {
      await removeKnowledgeDocument(`guide_${String(guide._id)}`);
    }
  }
  for (const budget of budgets) {
    if (budget.publicationStatus === KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED) {
      await ingestKnowledgeDocument(buildBudgetDocument(budget, dest));
    } else {
      await removeKnowledgeDocument(`budget_${String(budget._id)}`);
    }
  }
  for (const itin of itineraries) {
    if (itin.publicationStatus === KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED) {
      await ingestKnowledgeDocument(buildSampleItineraryDocument(itin, dest));
    } else {
      await removeKnowledgeDocument(`itin_${String(itin._id)}`);
    }
  }

  return { synced: true };
}

/**
 * Syncs core Wanderwise documentation and all published travel knowledge collections
 * (Destination, Attraction, Activity, TravelGuide, DestinationBudget, SampleItinerary),
 * and prunes stale managed chunks for unpublished/inactive/deleted records.
 * Never indexes private user trips, expenses, or conversations.
 */
export async function syncDefaultKnowledgeBase() {
  for (const doc of PLATFORM_KNOWLEDGE_DOCS) {
    await ingestKnowledgeDocument(doc);
  }

  const [publishedDestinations, activeActivities] = await Promise.all([
    Destination.find({ status: DESTINATION_STATUSES.PUBLISHED }).limit(500).lean(),
    Activity.find({ isActive: true }).limit(200).lean(),
  ]);

  const destMap = new Map(publishedDestinations.map((d) => [String(d._id), d]));
  const publishedDestIds = publishedDestinations.map((d) => d._id);

  const [publishedAttractions, publishedGuides, publishedBudgets, publishedItineraries] =
    publishedDestIds.length > 0
      ? await Promise.all([
          Attraction.find({
            destinationId: { $in: publishedDestIds },
            publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
          }).lean(),
          TravelGuide.find({
            destinationId: { $in: publishedDestIds },
            publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
          }).lean(),
          DestinationBudget.find({
            destinationId: { $in: publishedDestIds },
            publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
          }).lean(),
          SampleItinerary.find({
            destinationId: { $in: publishedDestIds },
            publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
          }).lean(),
        ])
      : [[], [], [], []];

  const activeManagedDocIds = new Set();

  for (const dest of publishedDestinations) {
    const doc = buildDestinationDocument(dest);
    activeManagedDocIds.add(doc.documentId);
    await ingestKnowledgeDocument(doc);
  }
  for (const activity of activeActivities) {
    const doc = buildActivityDocument(activity);
    activeManagedDocIds.add(doc.documentId);
    await ingestKnowledgeDocument(doc);
  }
  for (const attr of publishedAttractions) {
    const doc = buildAttractionDocument(attr, destMap.get(String(attr.destinationId)));
    activeManagedDocIds.add(doc.documentId);
    await ingestKnowledgeDocument(doc);
  }
  for (const guide of publishedGuides) {
    const doc = buildGuideDocument(guide, destMap.get(String(guide.destinationId)));
    activeManagedDocIds.add(doc.documentId);
    await ingestKnowledgeDocument(doc);
  }
  for (const budget of publishedBudgets) {
    const doc = buildBudgetDocument(budget, destMap.get(String(budget.destinationId)));
    activeManagedDocIds.add(doc.documentId);
    await ingestKnowledgeDocument(doc);
  }
  for (const itin of publishedItineraries) {
    const doc = buildSampleItineraryDocument(itin, destMap.get(String(itin.destinationId)));
    activeManagedDocIds.add(doc.documentId);
    await ingestKnowledgeDocument(doc);
  }

  // Prune any stale managed travel knowledge documents (unpublished, archived, rejected, deleted)
  const existingManaged = await AIKnowledgeChunk.find({
    documentId: { $regex: `^(${MANAGED_KNOWLEDGE_PREFIXES.join('|')})` },
  })
    .select('documentId')
    .lean();

  const staleDocIds = Array.from(
    new Set(
      existingManaged
        .map((c) => c.documentId)
        .filter((docId) => !activeManagedDocIds.has(docId))
    )
  );
  if (staleDocIds.length > 0) {
    await AIKnowledgeChunk.deleteMany({ documentId: { $in: staleDocIds } });
  }

  invalidateKnowledgeRetrievalCache();
  return {
    destinations: publishedDestinations.length,
    activities: activeActivities.length,
    attractions: publishedAttractions.length,
    guides: publishedGuides.length,
    budgets: publishedBudgets.length,
    itineraries: publishedItineraries.length,
    prunedStaleDocs: staleDocIds.length,
  };
}

export const syncAllTravelKnowledge = syncDefaultKnowledgeBase;

async function filterChunksByLiveEligibility(scoredEntries) {
  if (!scoredEntries || scoredEntries.length === 0) return [];

  const destIdsToCheck = Array.from(
    new Set(
      scoredEntries
        .map((e) => e.chunk.destinationId)
        .filter(Boolean)
        .map(String)
    )
  );

  const entityIdsByType = {
    Attraction: [],
    Activity: [],
    TravelGuide: [],
    DestinationBudget: [],
    SampleItinerary: [],
  };
  for (const entry of scoredEntries) {
    const et = entry.chunk.entityType;
    const eid = entry.chunk.entityId;
    if (et && eid && entityIdsByType[et]) {
      entityIdsByType[et].push(eid);
    }
  }

  const [pubDestDocs, pubAttrDocs, activeActDocs, pubGuideDocs, pubBudgetDocs, pubItinDocs] =
    await Promise.all([
      destIdsToCheck.length > 0
        ? Destination.find({
            _id: { $in: destIdsToCheck },
            status: DESTINATION_STATUSES.PUBLISHED,
          })
            .select('_id')
            .lean()
        : [],
      entityIdsByType.Attraction.length > 0
        ? Attraction.find({
            _id: { $in: entityIdsByType.Attraction },
            publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
          })
            .select('_id')
            .lean()
        : [],
      entityIdsByType.Activity.length > 0
        ? Activity.find({
            _id: { $in: entityIdsByType.Activity },
            isActive: true,
          })
            .select('_id')
            .lean()
        : [],
      entityIdsByType.TravelGuide.length > 0
        ? TravelGuide.find({
            _id: { $in: entityIdsByType.TravelGuide },
            publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
          })
            .select('_id')
            .lean()
        : [],
      entityIdsByType.DestinationBudget.length > 0
        ? DestinationBudget.find({
            _id: { $in: entityIdsByType.DestinationBudget },
            publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
          })
            .select('_id')
            .lean()
        : [],
      entityIdsByType.SampleItinerary.length > 0
        ? SampleItinerary.find({
            _id: { $in: entityIdsByType.SampleItinerary },
            publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
          })
            .select('_id')
            .lean()
        : [],
    ]);

  const validDestIds = new Set(pubDestDocs.map((d) => String(d._id)));
  const validByType = {
    Attraction: new Set(pubAttrDocs.map((d) => String(d._id))),
    Activity: new Set(activeActDocs.map((d) => String(d._id))),
    TravelGuide: new Set(pubGuideDocs.map((d) => String(d._id))),
    DestinationBudget: new Set(pubBudgetDocs.map((d) => String(d._id))),
    SampleItinerary: new Set(pubItinDocs.map((d) => String(d._id))),
  };

  return scoredEntries.filter(({ chunk }) => {
    if (chunk.destinationId && !validDestIds.has(String(chunk.destinationId))) {
      return false;
    }
    if (chunk.entityType && chunk.entityId && validByType[chunk.entityType]) {
      return validByType[chunk.entityType].has(String(chunk.entityId));
    }
    return true;
  });
}

/**
 * Retrieves top-K relevant knowledge chunks using vector cosine similarity with
 * keyword fallback, metadata filtering, deduplication, live moderation filtering, and injection sanitization.
 */
export async function retrieveKnowledgeChunks({
  query,
  category = null,
  destinationId = null,
  sourceType = null,
  entityType = null,
  limit = 6,
  minScore = 0.2,
  isAuthenticated = true,
}) {
  const normalizedQuery = String(query || '').trim();
  if (!normalizedQuery) {
    return {
      chunks: [],
      retrievalStrategy: 'none',
      insufficientEvidence: true,
      retrievedAt: new Date().toISOString(),
    };
  }

  const cacheKey = JSON.stringify({
    q: normalizedQuery.toLowerCase(),
    category,
    destinationId: destinationId ? String(destinationId) : null,
    sourceType,
    entityType,
    limit,
    isAuthenticated,
  });
  const cached = retrievalCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.value, freshness: 'CACHED' };
  }

  const count = await AIKnowledgeChunk.countDocuments();
  if (count === 0) {
    await syncDefaultKnowledgeBase();
  }

  const filter = {
    accessScope: isAuthenticated
      ? { $in: [KNOWLEDGE_ACCESS_SCOPES.PUBLIC, KNOWLEDGE_ACCESS_SCOPES.AUTHENTICATED] }
      : KNOWLEDGE_ACCESS_SCOPES.PUBLIC,
  };
  if (category) filter.category = String(category).toUpperCase();
  if (destinationId) filter.destinationId = destinationId;
  if (sourceType) filter.sourceType = sourceType;
  if (entityType) filter.entityType = entityType;

  const candidates = await AIKnowledgeChunk.find(filter).limit(2000).lean();
  const queryVec = computeDeterministicEmbedding(normalizedQuery);

  const vectorScored = candidates
    .map((chunk) => ({
      chunk,
      score: cosineSimilarity(queryVec, chunk.embedding || []),
    }))
    .filter((entry) => entry.score >= minScore)
    .sort((a, b) => b.score - a.score);

  let retrievalStrategy = 'vector_cosine';
  let eligible = await filterChunksByLiveEligibility(vectorScored.slice(0, Math.max(limit * 4, 24)));

  if (eligible.length === 0) {
    const words = normalizedQuery
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 3);

    if (words.length > 0) {
      const kwMatches = candidates
        .map((chunk) => {
          const hay = `${chunk.title} ${chunk.content}`.toLowerCase();
          const hits = words.filter((w) => hay.includes(w)).length;
          return { chunk, score: hits / words.length };
        })
        .filter((e) => e.score > 0)
        .sort((a, b) => b.score - a.score);

      const eligibleKw = await filterChunksByLiveEligibility(kwMatches.slice(0, Math.max(limit * 4, 24)));
      if (eligibleKw.length > 0) {
        retrievalStrategy = 'keyword_fallback';
        eligible = eligibleKw;
      }
    }
  }

  const seenHashes = new Set();
  const finalChunks = [];
  for (const item of eligible) {
    if (seenHashes.has(item.chunk.chunkHash)) continue;
    seenHashes.add(item.chunk.chunkHash);

    const guard = scanForPromptInjection(item.chunk.content);
    finalChunks.push({
      documentId: item.chunk.documentId,
      chunkIndex: item.chunk.chunkIndex,
      title: item.chunk.title,
      source: item.chunk.source,
      sourceType: item.chunk.sourceType,
      entityType: item.chunk.entityType || 'PlatformDoc',
      entityId: item.chunk.entityId || null,
      verificationStatus: item.chunk.verificationStatus || '',
      isEstimate: Boolean(item.chunk.isEstimate),
      lastVerifiedAt: item.chunk.lastVerifiedAt || null,
      category: item.chunk.category,
      destinationId: item.chunk.destinationId ? String(item.chunk.destinationId) : null,
      score: Number(item.score.toFixed(4)),
      content: guard.sanitizedText,
      injectionFlagged: guard.flagged,
      updatedAt: item.chunk.updatedAt,
    });

    if (finalChunks.length >= limit) break;
  }

  const result = {
    chunks: finalChunks,
    retrievalStrategy,
    insufficientEvidence: finalChunks.length === 0,
    freshness: 'LIVE',
    retrievedAt: new Date().toISOString(),
  };

  retrievalCache.set(cacheKey, {
    value: result,
    expiresAt: Date.now() + RETRIEVAL_CACHE_TTL_MS,
  });
  return result;
}
