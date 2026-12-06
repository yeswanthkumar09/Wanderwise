import { AppError } from '../../utils/AppError.js';
import { getActiveExchangeRates, normalizeBudgetRange } from '../../utils/currency.js';
import { Destination, DESTINATION_STATUSES } from '../destinations/destination.model.js';
import { sanitizePublicCoverImage } from '../destinations/mediaItem.schema.js';
import { SavedDestination } from '../destinations/savedDestination.model.js';
import { callPythonIntelligence } from '../intelligence/intelligence.client.js';
import { Attraction } from '../travelData/models/attraction.model.js';
import { DestinationBudget } from '../travelData/models/destinationBudget.model.js';
import { KNOWLEDGE_PUBLICATION_STATUSES } from '../travelData/models/provenance.schema.js';
import { SampleItinerary } from '../travelData/models/sampleItinerary.model.js';
import { loadTripWithAccess } from '../trips/trip.helpers.js';
import { TRIP_MEMBER_ROLES } from '../trips/trip.model.js';
import { RecommendationFeedback } from './recommendationFeedback.model.js';
import { TravelPreference } from './travelPreference.model.js';
import {
  RECOMMENDATION_CACHE_TTL_MS as CACHE_TTL_MS,
  invalidateAllRecommendationCaches,
  invalidateUserRecommendationCache,
  recommendationCache,
  similarityCache,
} from './recommendation.cache.js';

export { invalidateAllRecommendationCaches, invalidateUserRecommendationCache };

const STYLE_TO_CATEGORIES = Object.freeze({
  ADVENTURE: ['ADVENTURE', 'ALPINE', 'NATURE'],
  RELAXATION: ['WELLNESS', 'COASTAL'],
  CULTURAL: ['CULTURE', 'HERITAGE'],
  HISTORICAL: ['HERITAGE', 'CULTURE'],
  NATURE: ['NATURE', 'WILDLIFE', 'ALPINE'],
  SPIRITUAL: ['HERITAGE', 'CULTURE'],
  FOOD: ['CULINARY'],
  BEACH: ['COASTAL'],
  WILDLIFE: ['WILDLIFE', 'NATURE'],
  URBAN_EXPLORATION: ['URBAN', 'CULINARY'],
});

async function loadPublishedKnowledgeMap(destinationIds) {
  if (!Array.isArray(destinationIds) || destinationIds.length === 0) {
    return new Map();
  }

  const [attractions, budgets, itineraries] = await Promise.all([
    Attraction.find({
      destinationId: { $in: destinationIds },
      publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
    })
      .select('destinationId category activityTags')
      .lean(),
    DestinationBudget.find({
      destinationId: { $in: destinationIds },
      publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
    })
      .select('destinationId currency budgetLevel dailyTotalEstimate isEstimate travelerType')
      .lean(),
    SampleItinerary.find({
      destinationId: { $in: destinationIds },
      publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
    })
      .select('destinationId durationDays travelStyle activityTags budgetLevel')
      .lean(),
  ]);

  const map = new Map();
  const ensureEntry = (id) => {
    const key = String(id);
    if (!map.has(key)) {
      map.set(key, {
        attractionCount: 0,
        attractionCategories: new Set(),
        attractionActivityTags: new Set(),
        verifiedBudget: null,
        sampleItineraryDurations: new Set(),
        sampleItineraryStyles: new Set(),
      });
    }
    return map.get(key);
  };

  for (const attr of attractions) {
    const entry = ensureEntry(attr.destinationId);
    entry.attractionCount += 1;
    if (attr.category) entry.attractionCategories.add(String(attr.category).toUpperCase());
    for (const tag of attr.activityTags || []) {
      if (tag) entry.attractionActivityTags.add(String(tag).trim().toLowerCase());
    }
  }

  for (const bud of budgets) {
    const entry = ensureEntry(bud.destinationId);
    if (!entry.verifiedBudget || bud.budgetLevel === 'MODERATE') {
      entry.verifiedBudget = {
        currency: bud.currency,
        budgetLevel: bud.budgetLevel,
        dailyTotalEstimate: bud.dailyTotalEstimate,
        travelerType: bud.travelerType,
        isEstimate: Boolean(bud.isEstimate ?? true),
      };
    }
  }

  for (const itin of itineraries) {
    const entry = ensureEntry(itin.destinationId);
    if (itin.durationDays) entry.sampleItineraryDurations.add(Number(itin.durationDays));
    if (itin.travelStyle) entry.sampleItineraryStyles.add(String(itin.travelStyle).toUpperCase());
    for (const tag of itin.activityTags || []) {
      if (tag) entry.attractionActivityTags.add(String(tag).trim().toLowerCase());
    }
  }

  return map;
}

function serializeDestinationSummary(dest, knowledgeEntry = null) {
  return {
    id: String(dest._id),
    name: dest.name,
    slug: dest.slug,
    shortDescription: dest.shortDescription || '',
    country: dest.country || '',
    stateProvince: dest.stateProvince || '',
    cityLocality: dest.cityLocality || '',
    destinationType: dest.destinationType,
    categories: dest.categories || [],
    activityTags: dest.activityTags || [],
    budgetLevel: dest.budgetLevel || '',
    bestTimeToVisit: dest.bestTimeToVisit || [],
    climate: dest.climateInfo?.summary || dest.climate || '',
    languages: dest.languages || [],
    latitude: dest.latitude ?? null,
    longitude: dest.longitude ?? null,
    indicativeBudget: dest.indicativeBudget || { minPerDay: null, maxPerDay: null, currency: 'USD', isEstimate: true },
    typicalDurationDays: dest.typicalDurationDays || { min: null, max: null },
    attractionCount: knowledgeEntry?.attractionCount || 0,
    attractionCategories: knowledgeEntry ? Array.from(knowledgeEntry.attractionCategories) : [],
    attractionActivityTags: knowledgeEntry ? Array.from(knowledgeEntry.attractionActivityTags) : [],
    verifiedBudget: knowledgeEntry?.verifiedBudget || null,
    sampleItineraryDurations: knowledgeEntry ? Array.from(knowledgeEntry.sampleItineraryDurations) : [],
    sampleItineraryStyles: knowledgeEntry ? Array.from(knowledgeEntry.sampleItineraryStyles) : [],
    coverImage: sanitizePublicCoverImage(dest.coverImage),
    featured: Boolean(dest.featured),
    provenance: dest.provenance || null,
  };
}

function fallbackScoreDestinations({ destinations, preferences, signals, limit, exchangeRates = null }) {
  const prefCats = new Set((preferences.preferredCategories || []).map((c) => c.toUpperCase()));
  const prefStyles = new Set((preferences.preferredTravelStyles || []).map((s) => s.toUpperCase()));
  const styleCats = new Set();
  for (const st of prefStyles) {
    for (const c of STYLE_TO_CATEGORIES[st] || []) styleCats.add(c);
  }
  const prefActivityTags = new Set(
    (preferences.preferredActivityTags || []).map((t) => String(t).trim().toLowerCase()).filter(Boolean)
  );
  const filterActivityTag = (preferences.filterActivityTag || '').trim().toLowerCase();
  const filterBudgetLevel = (preferences.filterBudgetLevel || '').trim().toUpperCase();
  const filterCategory = (preferences.filterCategory || '').trim().toUpperCase();
  const prefBudgetLevel = (preferences.preferredBudgetLevel || '').trim().toUpperCase();
  const prefClimate = (preferences.preferredClimate || '').trim().toLowerCase();
  const prefMinDays = preferences.minDurationDays ?? null;
  const prefMaxDays = preferences.maxDurationDays ?? null;
  const excludedCats = new Set((preferences.excludedCategories || []).map((c) => c.toUpperCase()));
  const excludedCountries = new Set((preferences.excludedCountries || []).map((c) => c.toLowerCase()));
  const dismissedIds = new Set((signals.dismissedDestinationIds || []).map(String));
  const savedCats = new Set((signals.savedCategories || []).map((c) => c.toUpperCase()));
  const relevantIds = new Set((signals.relevantDestinationIds || []).map(String));
  const notRelevantIds = new Set((signals.notRelevantDestinationIds || []).map(String));
  const maxBudget = preferences.maxBudgetPerDay;
  const prefCurrency = (preferences.budgetCurrency || preferences.currency || 'USD').toUpperCase();

  const isColdStart =
    prefCats.size === 0 &&
    styleCats.size === 0 &&
    prefActivityTags.size === 0 &&
    !prefBudgetLevel &&
    !filterActivityTag &&
    !filterBudgetLevel &&
    !filterCategory &&
    savedCats.size === 0 &&
    relevantIds.size === 0 &&
    (maxBudget === null || maxBudget === undefined) &&
    !prefMinDays &&
    !prefMaxDays &&
    !prefClimate;

  const scored = [];
  let filteredOutCount = 0;

  for (const dest of destinations) {
    const id = String(dest.id);
    if (dismissedIds.has(id)) {
      filteredOutCount += 1;
      continue;
    }

    const cats = new Set((dest.categories || []).map((c) => c.toUpperCase()));
    const attractionCats = new Set((dest.attractionCategories || []).map((c) => c.toUpperCase()));
    const allTags = new Set(
      [...(dest.activityTags || []), ...(dest.attractionActivityTags || [])]
        .map((t) => String(t).trim().toLowerCase())
        .filter(Boolean)
    );
    const destBudgetLevel = (dest.budgetLevel || dest.verifiedBudget?.budgetLevel || '').toUpperCase();

    if ([...cats].some((c) => excludedCats.has(c))) {
      filteredOutCount += 1;
      continue;
    }
    if (excludedCountries.has((dest.country || '').toLowerCase())) {
      filteredOutCount += 1;
      continue;
    }
    if (filterCategory && !cats.has(filterCategory) && !attractionCats.has(filterCategory)) {
      filteredOutCount += 1;
      continue;
    }
    if (filterActivityTag && !allTags.has(filterActivityTag)) {
      filteredOutCount += 1;
      continue;
    }
    if (filterBudgetLevel && destBudgetLevel !== filterBudgetLevel) {
      filteredOutCount += 1;
      continue;
    }

    const budgetCurrency = (
      dest.indicativeBudget?.minPerDay != null || dest.indicativeBudget?.maxPerDay != null
        ? dest.indicativeBudget?.currency
        : dest.verifiedBudget?.currency
    ) || 'USD';
    const rawMin = dest.indicativeBudget?.minPerDay ?? dest.verifiedBudget?.dailyTotalEstimate ?? null;
    const rawMax = dest.indicativeBudget?.maxPerDay ?? dest.verifiedBudget?.dailyTotalEstimate ?? null;

    const normalizedRange = normalizeBudgetRange({
      minAmount: rawMin,
      maxAmount: rawMax,
      fromCurrency: budgetCurrency,
      toCurrency: prefCurrency,
      rates: exchangeRates,
    });

    if (
      maxBudget !== null &&
      maxBudget !== undefined &&
      normalizedRange.available &&
      normalizedRange.minAmount !== null &&
      normalizedRange.minAmount > Number(maxBudget)
    ) {
      filteredOutCount += 1;
      continue;
    }

    let score = dest.featured ? 0.1 : 0;
    const reasons = [];

    const catMatches = [...cats].filter((c) => prefCats.has(c));
    const attrCatMatches = [...attractionCats].filter((c) => prefCats.has(c) && !cats.has(c));
    if (catMatches.length > 0 || attrCatMatches.length > 0) {
      const effectiveMatches = catMatches.length + 0.5 * attrCatMatches.length;
      score += 0.28 * Math.min(1, effectiveMatches / Math.max(1, prefCats.size));
      if (catMatches.length > 0) {
        reasons.push(`Matches your preferred categories: ${catMatches.join(', ')}.`);
      }
      if (attrCatMatches.length > 0) {
        reasons.push(`Published attractions align with ${attrCatMatches.join(', ')}.`);
      }
    }

    const styleMatches = [...cats].filter((c) => styleCats.has(c));
    if (styleMatches.length > 0) {
      score += 0.18 * (styleMatches.length / Math.max(1, styleCats.size));
      reasons.push(`Aligns with your travel style (${styleMatches.join(', ')}).`);
    }

    const tagTargets = new Set(prefActivityTags);
    if (filterActivityTag) tagTargets.add(filterActivityTag);
    const tagMatches = [...allTags].filter((t) => tagTargets.has(t));
    if (tagMatches.length > 0) {
      score += 0.12 * (tagMatches.length / Math.max(1, tagTargets.size));
      reasons.push(`Supports curated activities: ${tagMatches.join(', ')}.`);
    }

    const savedMatches = [...cats].filter((c) => savedCats.has(c));
    if (savedMatches.length > 0) {
      score += 0.15 * (savedMatches.length / Math.max(1, savedCats.size));
      reasons.push(`Similar to destinations you saved (${savedMatches.join(', ')}).`);
    }

    let budgetComparisonStatus = normalizedRange.available
      ? normalizedRange.conversionApplied
        ? 'CONVERTED'
        : 'EXACT'
      : normalizedRange.reason || 'NONE';

    if (maxBudget !== null && maxBudget !== undefined) {
      if (normalizedRange.reason === 'EXCHANGE_RATE_UNAVAILABLE') {
        budgetComparisonStatus = 'EXCHANGE_RATE_UNAVAILABLE';
        reasons.push(
          `Budget comparison skipped: exchange rate unavailable between ${budgetCurrency} and ${prefCurrency} (indicative estimate is in ${budgetCurrency}).`
        );
      } else if (normalizedRange.available && normalizedRange.maxAmount !== null) {
        const convNote = normalizedRange.conversionApplied
          ? ` (normalized estimate from ${budgetCurrency})`
          : '';
        if (normalizedRange.maxAmount <= Number(maxBudget)) {
          score += 0.15;
          reasons.push(`Estimated daily budget fits within your target maximum${convNote}.`);
        } else if (normalizedRange.minAmount !== null && normalizedRange.minAmount <= Number(maxBudget)) {
          score += 0.075;
          reasons.push(`Lower-end estimated daily budget fits your target maximum${convNote}.`);
        }
      }
    } else if (prefBudgetLevel && destBudgetLevel === prefBudgetLevel) {
      score += 0.12;
      reasons.push(`Matches your ${prefBudgetLevel.toLowerCase()} budget tier estimate.`);
    }

    const dMin = dest.typicalDurationDays?.min;
    const dMax = dest.typicalDurationDays?.max;
    const itineraryDurations = (dest.sampleItineraryDurations || []).map(Number).filter(Boolean);
    if (prefMinDays || prefMaxDays) {
      const uMin = prefMinDays || 1;
      const uMax = prefMaxDays || 30;
      if (dMin != null && dMax != null && dMin <= uMax && dMax >= uMin) {
        score += 0.1;
        reasons.push(`Fits your preferred trip duration (${dMin}-${dMax} days).`);
      } else if (itineraryDurations.some((d) => d >= uMin && d <= uMax)) {
        score += 0.09;
        reasons.push(
          `Verified sample itinerary matches your trip duration (${Math.min(...itineraryDurations)}-${Math.max(...itineraryDurations)} days).`
        );
      }
    }

    const climate = (dest.climate || '').trim().toLowerCase();
    if (prefClimate && climate && climate.includes(prefClimate)) {
      score += 0.08;
      reasons.push(`Matches your preferred ${prefClimate} climate.`);
    }

    if (relevantIds.has(id)) {
      score += 0.15;
      reasons.push('Boosted based on your positive feedback.');
    }
    if (notRelevantIds.has(id)) {
      score = Math.max(0, score - 0.25);
    }

    if ((dest.attractionCount || 0) > 0) {
      score += Math.min(0.04, dest.attractionCount * 0.015);
      if (isColdStart || itineraryDurations.length > 0) {
        reasons.push('Includes published Wanderwise attractions and curated planning knowledge.');
      }
    }

    if (reasons.length === 0) {
      reasons.push(
        isColdStart
          ? 'General discovery recommendation based on verified published metadata.'
          : 'Published destination matching your general travel criteria.'
      );
    }

    scored.push({
      destinationId: id,
      score: Number(score.toFixed(4)),
      isColdStart,
      budgetComparisonStatus,
      reasons,
    });
  }

  scored.sort((a, b) => b.score - a.score || a.destinationId.localeCompare(b.destinationId));
  return {
    isColdStart,
    filteredOutCount,
    recommendations: scored.slice(0, limit),
    algorithm: 'express_deterministic_knowledge_fallback_v2',
  };
}

function fallbackSimilarDestinations({ source, candidates, limit }) {
  const srcCats = new Set((source.categories || []).map((c) => c.toUpperCase()));
  const srcActs = new Set(
    [...(source.activityTags || []), ...(source.attractionActivityTags || [])]
      .map((t) => String(t).trim().toLowerCase())
      .filter(Boolean)
  );
  const srcBudgetLevel = (source.budgetLevel || '').toUpperCase();
  const results = [];
  for (const cand of candidates) {
    if (String(cand.id) === String(source.id)) continue;
    const candCats = new Set((cand.categories || []).map((c) => c.toUpperCase()));
    const candActs = new Set(
      [...(cand.activityTags || []), ...(cand.attractionActivityTags || [])]
        .map((t) => String(t).trim().toLowerCase())
        .filter(Boolean)
    );
    const shared = [...srcCats].filter((c) => candCats.has(c));
    const sharedActs = [...srcActs].filter((t) => candActs.has(t));
    let score = shared.length * 0.35 + sharedActs.length * 0.15;
    if (source.destinationType && source.destinationType === cand.destinationType) score += 0.2;
    if (srcBudgetLevel && srcBudgetLevel === (cand.budgetLevel || '').toUpperCase()) score += 0.1;
    if (source.country && source.country.toLowerCase() === (cand.country || '').toLowerCase()) {
      score += 0.15;
    }
    if (score <= 0) continue;
    const reasons = [];
    if (shared.length > 0) reasons.push(`Shares categories: ${shared.join(', ')}.`);
    if (sharedActs.length > 0) reasons.push(`Shares activities: ${sharedActs.join(', ')}.`);
    if (srcBudgetLevel && srcBudgetLevel === (cand.budgetLevel || '').toUpperCase()) {
      reasons.push(`Similar ${srcBudgetLevel.toLowerCase()} budget tier.`);
    }
    if (source.destinationType === cand.destinationType) {
      reasons.push(`Same destination type (${cand.destinationType}).`);
    }
    if (source.country?.toLowerCase() === (cand.country || '').toLowerCase()) {
      reasons.push(`Located in ${cand.country}.`);
    }
    results.push({
      destinationId: String(cand.id),
      similarityScore: Number(Math.min(1, score).toFixed(4)),
      reasons,
    });
  }
  results.sort((a, b) => b.similarityScore - a.similarityScore);
  return { similar: results.slice(0, limit), algorithm: 'express_similarity_fallback_v2' };
}

export async function getMyTravelPreferences({ userId }) {
  const pref = await TravelPreference.findOne({ userId }).lean();
  return (
    pref || {
      userId: String(userId),
      preferredCategories: [],
      preferredTravelStyles: [],
      preferredClimate: '',
      preferredBudget: { minPerDay: null, maxPerDay: null, currency: 'USD' },
      preferredDurationDays: { min: null, max: null },
      preferredTravelModes: [],
      preferredRegions: [],
      groupPreference: 'ANY',
      accessibilityNotes: '',
      preferredLanguages: [],
      excludedCategories: [],
      excludedCountries: [],
    }
  );
}

export async function upsertMyTravelPreferences({ userId, payload }) {
  const updated = await TravelPreference.findOneAndUpdate(
    { userId },
    { $set: { ...payload, userId } },
    { new: true, upsert: true, runValidators: true }
  ).lean();

  invalidateUserRecommendationCache(userId);
  return updated;
}

export async function recommendDestinations({ userId = null, query = {} }) {
  const limit = Number(query.limit || 9);
  const page = Number(query.page || 1);
  const cacheKey = `${userId || 'anon'}:${limit}:${page}:${query.maxBudget ?? ''}:${query.currency ?? ''}:${query.category ?? ''}:${query.style ?? ''}:${query.activityTag ?? ''}:${query.budgetLevel ?? ''}`;
  const cached = recommendationCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.data, cached: true };
  }

  const published = await Destination.find({ status: DESTINATION_STATUSES.PUBLISHED }).lean();
  const knowledgeMap = await loadPublishedKnowledgeMap(published.map((d) => d._id));
  const destSummaries = published.map((d) =>
    serializeDestinationSummary(d, knowledgeMap.get(String(d._id)))
  );
  const destMap = new Map(destSummaries.map((d) => [d.id, d]));

  let preferences = {
    preferredCategories: query.category ? [query.category] : [],
    preferredTravelStyles: query.style ? [query.style] : [],
    preferredActivityTags: query.activityTag ? [query.activityTag] : [],
    preferredBudgetLevel: query.budgetLevel || '',
    preferredClimate: '',
    maxBudgetPerDay: query.maxBudget ?? null,
    budgetCurrency: query.currency || 'USD',
    filterCategory: query.category || '',
    filterActivityTag: query.activityTag || '',
    filterBudgetLevel: query.budgetLevel || '',
    minDurationDays: null,
    maxDurationDays: null,
    excludedCategories: [],
    excludedCountries: [],
  };

  let signals = {
    savedCategories: [],
    dismissedDestinationIds: [],
    relevantDestinationIds: [],
    notRelevantDestinationIds: [],
  };

  if (userId) {
    const [prefDoc, savedDocs, feedbackDocs] = await Promise.all([
      TravelPreference.findOne({ userId }).lean(),
      SavedDestination.find({ userId }).populate('destinationId', 'categories status').lean(),
      RecommendationFeedback.find({ userId }).lean(),
    ]);

    if (prefDoc) {
      preferences = {
        preferredCategories: query.category
          ? [query.category]
          : prefDoc.preferredCategories || [],
        preferredTravelStyles: query.style
          ? [query.style]
          : prefDoc.preferredTravelStyles || [],
        preferredActivityTags: query.activityTag ? [query.activityTag] : [],
        preferredBudgetLevel: query.budgetLevel || '',
        preferredClimate: prefDoc.preferredClimate || '',
        maxBudgetPerDay:
          query.maxBudget !== undefined
            ? query.maxBudget
            : prefDoc.preferredBudget?.maxPerDay ?? null,
        budgetCurrency: query.currency || prefDoc.preferredBudget?.currency || 'USD',
        filterCategory: query.category || '',
        filterActivityTag: query.activityTag || '',
        filterBudgetLevel: query.budgetLevel || '',
        minDurationDays: prefDoc.preferredDurationDays?.min ?? null,
        maxDurationDays: prefDoc.preferredDurationDays?.max ?? null,
        excludedCategories: prefDoc.excludedCategories || [],
        excludedCountries: prefDoc.excludedCountries || [],
      };
    }

    const savedCats = [];
    for (const s of savedDocs) {
      if (s.destinationId?.status === DESTINATION_STATUSES.PUBLISHED) {
        savedCats.push(...(s.destinationId.categories || []));
      }
    }
    signals = {
      savedCategories: Array.from(new Set(savedCats)),
      dismissedDestinationIds: feedbackDocs
        .filter((f) => f.action === 'DISMISSED')
        .map((f) => String(f.destinationId)),
      relevantDestinationIds: feedbackDocs
        .filter((f) => f.action === 'RELEVANT')
        .map((f) => String(f.destinationId)),
      notRelevantDestinationIds: feedbackDocs
        .filter((f) => f.action === 'NOT_RELEVANT')
        .map((f) => String(f.destinationId)),
    };
  }

  const exchangeRates = getActiveExchangeRates();
  const pyRes = await callPythonIntelligence('/internal/recommendations/score', {
    destinations: destSummaries,
    preferences,
    signals,
    exchangeRates,
    limit: limit * page,
  });

  const engineResult = pyRes.ok
    ? pyRes.data
    : fallbackScoreDestinations({
        destinations: destSummaries,
        preferences,
        signals,
        exchangeRates,
        limit: limit * page,
      });

  const startIdx = (page - 1) * limit;
  const paged = (engineResult.recommendations || []).slice(startIdx, startIdx + limit);
  const items = paged
    .map((r) => {
      const dest = destMap.get(String(r.destinationId));
      if (!dest) return null;
      return {
        destination: dest,
        score: r.score,
        isColdStart: Boolean(r.isColdStart ?? engineResult.isColdStart),
        budgetComparisonStatus: r.budgetComparisonStatus || 'NONE',
        reasons: r.reasons || [],
      };
    })
    .filter(Boolean);

  const responsePayload = {
    isColdStart: Boolean(engineResult.isColdStart),
    mode: engineResult.isColdStart ? 'GENERAL_DISCOVERY' : 'PERSONALIZED',
    providerSource: pyRes.ok ? 'python_intelligence' : 'express_fallback',
    algorithm: engineResult.algorithm,
    budgetCurrencyUsed: preferences.budgetCurrency || 'USD',
    filteredOutCount: engineResult.filteredOutCount ?? 0,
    generatedAt: new Date().toISOString(),
    cached: false,
    items,
  };

  recommendationCache.set(cacheKey, {
    data: responsePayload,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });

  return responsePayload;
}

export async function findSimilarDestinations({ destinationId, limit = 6 }) {
  const cacheKey = `${destinationId}:${limit}`;
  const cached = similarityCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.data, cached: true };
  }

  const sourceDoc = await Destination.findOne({
    _id: destinationId,
    status: DESTINATION_STATUSES.PUBLISHED,
  }).lean();
  if (!sourceDoc) {
    throw new AppError(404, 'DESTINATION_NOT_FOUND', 'Published destination not found.');
  }

  const allPublished = await Destination.find({ status: DESTINATION_STATUSES.PUBLISHED }).lean();
  const knowledgeMap = await loadPublishedKnowledgeMap(allPublished.map((d) => d._id));
  const source = serializeDestinationSummary(sourceDoc, knowledgeMap.get(String(sourceDoc._id)));
  const candidates = allPublished.map((d) =>
    serializeDestinationSummary(d, knowledgeMap.get(String(d._id)))
  );
  const candMap = new Map(candidates.map((c) => [c.id, c]));

  const pyRes = await callPythonIntelligence('/internal/recommendations/similar', {
    source,
    candidates,
    limit,
  });

  const engineResult = pyRes.ok
    ? pyRes.data
    : fallbackSimilarDestinations({ source, candidates, limit });

  const items = (engineResult.similar || [])
    .map((r) => {
      const dest = candMap.get(String(r.destinationId));
      if (!dest) return null;
      return {
        destination: dest,
        similarityScore: r.similarityScore,
        reasons: r.reasons || [],
      };
    })
    .filter(Boolean);

  const result = {
    sourceDestinationId: String(sourceDoc._id),
    providerSource: pyRes.ok ? 'python_intelligence' : 'express_fallback',
    algorithm: engineResult.algorithm,
    generatedAt: new Date().toISOString(),
    cached: false,
    items,
  };

  similarityCache.set(cacheKey, { data: result, expiresAt: Date.now() + CACHE_TTL_MS });
  return result;
}

export async function recommendForTrip({ tripId, userId, limit = 6 }) {
  const { trip } = await loadTripWithAccess(
    tripId,
    userId,
    [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER],
    { allowArchivedMutation: true }
  );

  const existingIds = new Set((trip.destinationIds || []).map(String));
  const durationDays =
    trip.startDate && trip.endDate
      ? Math.max(1, Math.round((new Date(trip.endDate) - new Date(trip.startDate)) / 86400000) + 1)
      : null;

  const published = await Destination.find({ status: DESTINATION_STATUSES.PUBLISHED }).lean();
  const filteredPublished = published.filter((d) => !existingIds.has(String(d._id)));
  const knowledgeMap = await loadPublishedKnowledgeMap(filteredPublished.map((d) => d._id));
  const candidates = filteredPublished.map((d) =>
    serializeDestinationSummary(d, knowledgeMap.get(String(d._id)))
  );
  const candMap = new Map(candidates.map((c) => [c.id, c]));

  const perDayBudget =
    durationDays && (trip.budget?.estimatedTotal > 0 || trip.budget?.total > 0)
      ? Math.round((trip.budget?.estimatedTotal || trip.budget?.total) / durationDays)
      : null;

  const preferences = {
    preferredCategories: [],
    preferredTravelStyles: trip.travelPreferences?.styles || [],
    maxBudgetPerDay: perDayBudget,
    budgetCurrency: trip.budget?.currency || 'USD',
    minDurationDays: 1,
    maxDurationDays: durationDays,
    excludedCategories: [],
    excludedCountries: [],
  };

  const exchangeRates = getActiveExchangeRates();
  const pyRes = await callPythonIntelligence('/internal/recommendations/score', {
    destinations: candidates,
    preferences,
    signals: {},
    exchangeRates,
    limit,
  });

  const engineResult = pyRes.ok
    ? pyRes.data
    : fallbackScoreDestinations({
        destinations: candidates,
        preferences,
        signals: {},
        exchangeRates,
        limit,
      });

  const items = (engineResult.recommendations || [])
    .map((r) => {
      const dest = candMap.get(String(r.destinationId));
      if (!dest) return null;
      return {
        destination: dest,
        score: r.score,
        reasons: r.reasons || [],
      };
    })
    .filter(Boolean);

  return {
    tripId: String(trip._id),
    providerSource: pyRes.ok ? 'python_intelligence' : 'express_fallback',
    algorithm: engineResult.algorithm,
    generatedAt: new Date().toISOString(),
    items,
  };
}

export async function recordFeedback({ userId, payload }) {
  const dest = await Destination.findOne({
    _id: payload.destinationId,
    status: DESTINATION_STATUSES.PUBLISHED,
  }).lean();
  if (!dest) {
    throw new AppError(404, 'DESTINATION_NOT_FOUND', 'Published destination not found.');
  }

  const feedback = await RecommendationFeedback.findOneAndUpdate(
    { userId, destinationId: payload.destinationId, action: payload.action },
    {
      $set: {
        userId,
        destinationId: payload.destinationId,
        tripId: payload.tripId || null,
        action: payload.action,
        source: payload.source || 'DISCOVERY',
      },
    },
    { new: true, upsert: true }
  ).lean();

  invalidateUserRecommendationCache(userId);
  return {
    id: String(feedback._id),
    destinationId: String(feedback.destinationId),
    action: feedback.action,
    source: feedback.source,
    createdAt: feedback.createdAt,
  };
}

/**
 * Phase 7 readiness contract: structured destination lookup for future AI Copilot.
 */
export async function retrieveDestinationInformation({ slugOrId }) {
  const isObjectId = /^[0-9a-fA-F]{24}$/.test(String(slugOrId));
  const query = isObjectId
    ? { _id: slugOrId, status: DESTINATION_STATUSES.PUBLISHED }
    : { slug: String(slugOrId).toLowerCase(), status: DESTINATION_STATUSES.PUBLISHED };

  const dest = await Destination.findOne(query).lean();
  if (!dest) {
    throw new AppError(404, 'DESTINATION_NOT_FOUND', 'Published destination not found.');
  }

  const knowledgeMap = await loadPublishedKnowledgeMap([dest._id]);
  return {
    destination: serializeDestinationSummary(dest, knowledgeMap.get(String(dest._id))),
    provenance: dest.provenance || null,
    retrievedAt: new Date().toISOString(),
  };
}
