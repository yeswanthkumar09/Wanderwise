import { AppError } from '../../utils/AppError.js';
import { recordAuditLog } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../audit/auditLog.model.js';
import { Destination, DESTINATION_STATUSES } from '../destinations/destination.model.js';
import { getAuthoritativeBudget } from '../expenses/expense.service.js';
import { callPythonIntelligence } from '../intelligence/intelligence.client.js';
import { reorderActivities } from '../trips/itinerary.service.js';
import { ItineraryActivity } from '../trips/itineraryActivity.model.js';
import { ItineraryDay } from '../trips/itineraryDay.model.js';
import { loadTripWithAccess, validateTripItinerary } from '../trips/trip.helpers.js';
import { TRIP_MEMBER_ROLES } from '../trips/trip.model.js';
import {
  fetchRouteFromProvider,
  fetchRouteMatrixFromProvider,
  haversineDistanceKm,
} from './routing.provider.js';

function fallbackOptimizeRoute({ stops, matrix, fixedStart, fixedEnd, lockedIndices = [] }) {
  const n = stops.length;
  const originalSeq = Array.from({ length: n }, (_, i) => i);
  const cost = (seq) => {
    let total = 0;
    for (let i = 0; i < seq.length - 1; i += 1) {
      total += Number(matrix[seq[i]][seq[i + 1]] || 0);
    }
    return total;
  };
  const originalDist = cost(originalSeq);

  const fixed = new Set(lockedIndices);
  if (fixedStart) fixed.add(0);
  if (fixedEnd) fixed.add(n - 1);

  const seq = Array(n).fill(null);
  for (const pos of fixed) seq[pos] = pos;

  const remaining = new Set(originalSeq.filter((i) => !fixed.has(i)));
  for (let pos = 0; pos < n; pos += 1) {
    if (seq[pos] !== null) continue;
    const prev = pos > 0 && seq[pos - 1] !== null ? seq[pos - 1] : null;
    let chosen;
    if (prev === null) {
      chosen = Math.min(...remaining);
    } else {
      chosen = [...remaining].sort((a, b) => matrix[prev][a] - matrix[prev][b] || a - b)[0];
    }
    seq[pos] = chosen;
    remaining.delete(chosen);
  }

  const optimizedDist = cost(seq);
  return {
    originalSequence: originalSeq,
    optimizedSequence: seq,
    originalDistanceKm: Number(originalDist.toFixed(2)),
    optimizedDistanceKm: Number(optimizedDist.toFixed(2)),
    distanceSavedKm: Number(Math.max(0, originalDist - optimizedDist).toFixed(2)),
    isHeuristic: true,
    usedStraightLineApproximation: true,
    algorithm: 'express_nearest_neighbor_fallback_v1',
    explanation: `Heuristic nearest-neighbor ordering (${Number(optimizedDist.toFixed(2))} km).`,
  };
}

function fallbackOptimizeItinerary({ activities, lockedIds = new Set() }) {
  const originalOrder = activities.map((a) => String(a._id));
  const pinned = new Map();
  const movable = [];
  activities.forEach((a, idx) => {
    if (a.status === 'COMPLETED' || lockedIds.has(String(a._id))) {
      pinned.set(idx, a);
    } else {
      movable.push(a);
    }
  });

  const timed = movable
    .filter((a) => a.startTime)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  const untimed = movable.filter((a) => !a.startTime);
  const reordered = [...timed, ...untimed];

  let ptr = 0;
  const proposedOrder = activities.map((_, idx) => {
    if (pinned.has(idx)) return String(pinned.get(idx)._id);
    const nextAct = reordered[ptr];
    ptr += 1;
    return String(nextAct._id);
  });

  return {
    originalOrder,
    proposedOrder,
    changed: JSON.stringify(originalOrder) !== JSON.stringify(proposedOrder),
    warnings: [],
    isHeuristic: true,
    explanation:
      'Proposed order sorts flexible activities chronologically while preserving completed/locked items.',
  };
}

export async function calculateRoute({ points, mode = 'DRIVING' }) {
  return fetchRouteFromProvider({ points, mode });
}

export async function calculateRouteMatrix({ locations, mode = 'DRIVING' }) {
  return fetchRouteMatrixFromProvider({ locations, mode });
}

export async function optimizeMultiStopRoute({
  tripId,
  userId,
  stops,
  mode = 'DRIVING',
  fixedStart = true,
  fixedEnd = false,
  lockedIndices = [],
}) {
  await loadTripWithAccess(
    tripId,
    userId,
    [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER],
    { allowArchivedMutation: true }
  );

  const matrixRes = await fetchRouteMatrixFromProvider({ locations: stops, mode });
  const matrix = matrixRes.available && matrixRes.distanceMatrixKm
    ? matrixRes.distanceMatrixKm
    : stops.map((a, i) =>
        stops.map((b, j) =>
          i === j ? 0 : Number(haversineDistanceKm(a.lat, a.lng, b.lat, b.lng).toFixed(2))
        )
      );

  const pyRes = await callPythonIntelligence('/internal/routing/optimize', {
    stops,
    distanceMatrixKm: matrix,
    fixedStart,
    fixedEnd,
    lockedIndices,
  });

  const opt = pyRes.ok
    ? pyRes.data
    : fallbackOptimizeRoute({ stops, matrix, fixedStart, fixedEnd, lockedIndices });

  const proposedStops = (opt.optimizedSequence || []).map((idx) => stops[idx]).filter(Boolean);
  const routePreview = await fetchRouteFromProvider({ points: proposedStops, mode });

  return {
    tripId: String(tripId),
    requiresConfirmation: true,
    providerSource: pyRes.ok ? 'python_intelligence' : 'express_fallback',
    routingProvider: matrixRes.provider,
    routingAttribution: matrixRes.attribution,
    retrievedAt: matrixRes.retrievedAt,
    cached: Boolean(matrixRes.cached),
    originalStops: stops,
    proposedStops,
    optimization: opt,
    routePreview,
  };
}

export async function optimizeItinerary({ tripId, userId, dayId, lockedActivityIds = [] }) {
  const { trip } = await loadTripWithAccess(
    tripId,
    userId,
    [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER],
    { allowArchivedMutation: true }
  );

  const day = await ItineraryDay.findOne({ _id: dayId, tripId: trip._id }).lean();
  if (!day) {
    throw new AppError(404, 'DAY_NOT_FOUND', 'Itinerary day not found for this trip.');
  }

  const activities = await ItineraryActivity.find({ tripId: trip._id, dayId: day._id })
    .sort({ order: 1, createdAt: 1 })
    .lean();

  const lockedSet = new Set(lockedActivityIds.map(String));
  const payloadActs = activities.map((a) => ({
    id: String(a._id),
    title: a.title,
    status: a.status || 'PENDING',
    locked: lockedSet.has(String(a._id)),
    startTime: a.startTime || null,
    lat: a.coordinates?.lat ?? null,
    lng: a.coordinates?.lng ?? null,
  }));

  const pyRes = await callPythonIntelligence('/internal/itinerary/optimize', {
    activities: payloadActs,
  });

  const opt = pyRes.ok
    ? pyRes.data
    : fallbackOptimizeItinerary({ activities, lockedIds: lockedSet });

  const actMap = new Map(activities.map((a) => [String(a._id), a]));
  const proposedActivities = (opt.proposedOrder || [])
    .map((id) => actMap.get(String(id)))
    .filter(Boolean)
    .map((a) => ({
      id: String(a._id),
      title: a.title,
      startTime: a.startTime || null,
      status: a.status || 'PENDING',
    }));

  return {
    tripId: String(trip._id),
    dayId: String(day._id),
    dayNumber: day.dayNumber,
    requiresConfirmation: true,
    providerSource: pyRes.ok ? 'python_intelligence' : 'express_fallback',
    originalActivities: activities.map((a) => ({
      id: String(a._id),
      title: a.title,
      startTime: a.startTime || null,
      status: a.status || 'PENDING',
    })),
    proposedActivities,
    ...opt,
  };
}

export async function applyItineraryOptimization({
  tripId,
  userId,
  userRole,
  dayId,
  orderedActivityIds,
  requestId,
}) {
  const result = await reorderActivities({ tripId, dayId, userId, orderedActivityIds });

  await recordAuditLog({
    actorId: userId,
    actorRole: userRole,
    action: AUDIT_ACTIONS.TRIP_UPDATED,
    entityType: AUDIT_ENTITY_TYPES.TRIP,
    entityId: String(tripId),
    changedFields: ['itineraryOrder'],
    metadata: { dayId: String(dayId), activityCount: orderedActivityIds.length },
    requestId,
  });

  return result;
}

export async function validateTripFeasibility({ tripId, userId }) {
  const { trip } = await loadTripWithAccess(
    tripId,
    userId,
    [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER],
    { allowArchivedMutation: true }
  );

  const [days, activities, budget, destinations] = await Promise.all([
    ItineraryDay.find({ tripId: trip._id }).sort({ dayNumber: 1 }).lean(),
    ItineraryActivity.find({ tripId: trip._id }).sort({ dayNumber: 1, order: 1 }).lean(),
    getAuthoritativeBudget({ tripId, userId }),
    trip.destinationIds?.length
      ? Destination.find({ _id: { $in: trip.destinationIds } }).lean()
      : Promise.resolve([]),
  ]);

  const baseValidation = validateTripItinerary({ trip, days, activities });
  const observations = [];

  for (const err of baseValidation.errors) {
    observations.push({
      ruleId: err.code,
      severity: 'ERROR',
      explanation: err.message,
      supportingData: { dayNumber: err.dayNumber ?? null, activityId: err.activityId ?? null },
      recommendedAction: 'Correct the invalid activity timing in the Itinerary Builder.',
    });
  }
  for (const warn of baseValidation.warnings) {
    observations.push({
      ruleId: warn.code,
      severity: 'WARNING',
      explanation: warn.message,
      supportingData: { dayNumber: warn.dayNumber ?? null },
      recommendedAction: 'Review day density or adjust trip dates/times.',
    });
  }
  for (const inf of baseValidation.info) {
    observations.push({
      ruleId: inf.code,
      severity: 'INFO',
      explanation: inf.message,
      supportingData: { activityId: inf.activityId ?? null },
      recommendedAction: 'Add location details or coordinates to enable full map plotting.',
    });
  }

  // 1. Trip duration vs destination count
  const durationDays = days.length;
  const destCount = (trip.destinationIds || []).length;
  if (durationDays > 0 && destCount > durationDays) {
    observations.push({
      ruleId: 'FEASIBILITY_TOO_MANY_DESTINATIONS',
      severity: 'WARNING',
      explanation: `Trip spans ${durationDays} days across ${destCount} destinations (less than 1 day per destination).`,
      supportingData: { durationDays, destinationCount: destCount },
      recommendedAction: 'Consider extending trip dates or focusing on fewer destinations.',
    });
  }

  // 2. Destination metadata completeness & unpublished destination check
  for (const d of destinations) {
    if (d.status !== DESTINATION_STATUSES.PUBLISHED) {
      observations.push({
        ruleId: 'UNPUBLISHED_DESTINATION_LINKED',
        severity: 'WARNING',
        explanation: `Destination "${d.name}" is currently ${d.status} and may no longer be publicly maintained.`,
        supportingData: { destinationId: String(d._id), status: d.status },
        recommendedAction: 'Verify destination availability before travel.',
      });
    }
    if (typeof d.latitude !== 'number' || typeof d.longitude !== 'number') {
      observations.push({
        ruleId: 'DESTINATION_MISSING_COORDINATES',
        severity: 'INFO',
        explanation: `Destination "${d.name}" has no verified coordinates for route calculation.`,
        supportingData: { destinationId: String(d._id) },
        recommendedAction: 'Supply coordinates manually in the route planner if needed.',
      });
    }
  }

  // 3. Consecutive activity distance check per day
  const byDay = new Map();
  for (const act of activities) {
    if (!act.dayId) continue;
    const k = String(act.dayId);
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(act);
  }
  for (const [dayKey, dayActs] of byDay.entries()) {
    let dayStraightKm = 0;
    for (let i = 0; i < dayActs.length - 1; i += 1) {
      const a = dayActs[i].coordinates;
      const b = dayActs[i + 1].coordinates;
      if (
        typeof a?.lat === 'number' &&
        typeof a?.lng === 'number' &&
        typeof b?.lat === 'number' &&
        typeof b?.lng === 'number'
      ) {
        dayStraightKm += haversineDistanceKm(a.lat, a.lng, b.lat, b.lng);
      }
    }
    if (dayStraightKm > 150) {
      observations.push({
        ruleId: 'HIGH_DAILY_TRAVEL_BURDEN',
        severity: 'WARNING',
        explanation: `Estimated straight-line travel between consecutive stops on Day ${dayActs[0]?.dayNumber || ''} is ${Math.round(dayStraightKm)} km.`,
        supportingData: { dayId: dayKey, estimatedStraightLineKm: Math.round(dayStraightKm) },
        recommendedAction: 'Group nearby activities on the same day using the Itinerary Optimizer.',
      });
    }
  }

  // 4. Phase 5 authoritative budget compatibility
  if (budget.isOverBudget) {
    observations.push({
      ruleId: 'PHASE5_BUDGET_EXCEEDED',
      severity: 'WARNING',
      explanation: `Actual recorded spending (${budget.currency} ${budget.actualSpent}) exceeds the configured trip budget (${budget.currency} ${budget.totalBudget}).`,
      supportingData: { actualSpent: budget.actualSpent, totalBudget: budget.totalBudget, currency: budget.currency },
      recommendedAction: 'Review expenses or adjust the trip budget in Expenses & Budget.',
    });
  }

  const counts = {
    ERROR: observations.filter((o) => o.severity === 'ERROR').length,
    WARNING: observations.filter((o) => o.severity === 'WARNING').length,
    INFO: observations.filter((o) => o.severity === 'INFO').length,
  };

  return {
    tripId: String(trip._id),
    isFeasible: counts.ERROR === 0,
    counts,
    observations,
    evaluatedAt: new Date().toISOString(),
  };
}
