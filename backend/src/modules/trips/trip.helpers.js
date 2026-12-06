import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { AppError } from '../../utils/AppError.js';
import { TRIP_MEMBER_ROLES, TRIP_STATUSES, Trip } from './trip.model.js';

const MAX_TRIP_DAYS = 90;

export function normalizeUtcDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function enumerateUtcDates(startDate, endDate) {
  const start = normalizeUtcDate(startDate);
  const end = normalizeUtcDate(endDate);
  if (!start || !end) return [];
  if (end < start) {
    throw new AppError(400, 'INVALID_DATE_RANGE', 'End date cannot precede start date');
  }

  const days = [];
  const cursor = new Date(start.getTime());
  while (cursor <= end) {
    days.push(new Date(cursor.getTime()));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    if (days.length > MAX_TRIP_DAYS) {
      throw new AppError(
        400,
        'TRIP_DURATION_EXCEEDED',
        `Trip duration cannot exceed ${MAX_TRIP_DAYS} days`
      );
    }
  }
  return days;
}

export function formatDateKey(date) {
  const d = normalizeUtcDate(date);
  return d ? d.toISOString().slice(0, 10) : '';
}

export function generateTripCode() {
  return `TRP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export function parseTimeToMinutes(timeStr) {
  if (!timeStr) return null;
  const [hours, mins] = timeStr.split(':').map(Number);
  return hours * 60 + mins;
}

export function computeDurationMinutes(startTime, endTime, fallback = null) {
  const s = parseTimeToMinutes(startTime);
  const e = parseTimeToMinutes(endTime);
  if (s !== null && e !== null && e > s) {
    return e - s;
  }
  return fallback;
}

/**
 * Checks whether a candidate activity's time window overlaps with existing activities on the same day.
 * Returns an array of conflicting activity summaries without throwing, so callers can warn clearly.
 */
export function detectTimeConflicts(candidate, dayActivities, excludeActivityId = null) {
  if (!candidate?.startTime) return [];
  const candStart = parseTimeToMinutes(candidate.startTime);
  const candEnd = candidate.endTime
    ? parseTimeToMinutes(candidate.endTime)
    : candStart + (candidate.durationMinutes || 30);

  const conflicts = [];
  for (const act of dayActivities) {
    if (excludeActivityId && String(act._id || act.id) === String(excludeActivityId)) {
      continue;
    }
    if (!act.startTime) continue;
    const actStart = parseTimeToMinutes(act.startTime);
    const actEnd = act.endTime
      ? parseTimeToMinutes(act.endTime)
      : actStart + (act.durationMinutes || 30);

    if (candStart < actEnd && actStart < candEnd) {
      conflicts.push({
        activityId: String(act._id || act.id),
        title: act.title,
        startTime: act.startTime,
        endTime: act.endTime || null,
      });
    }
  }
  return conflicts;
}

/**
 * Runs a callback inside a MongoDB transaction when the deployment supports transactions
 * (e.g. replica set / sharded cluster). On standalone MongoDB or single-node MemoryServer,
 * executes sequentially without a session to preserve compatibility.
 */
export async function withOptionalTransaction(work) {
  const topologyType = mongoose.connection.client?.topology?.description?.type || '';
  const supportsTransactions =
    topologyType === 'ReplicaSetWithPrimary' || topologyType === 'Sharded';

  if (!supportsTransactions) {
    return work(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

/**
 * Loads a trip and enforces membership and role authorization.
 * Non-members never receive private trip details.
 */
export async function loadTripWithAccess(
  tripId,
  userId,
  allowedRoles = [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER],
  { allowArchivedMutation = false } = {}
) {
  const trip = await Trip.findById(tripId);
  if (!trip) {
    throw new AppError(404, 'TRIP_NOT_FOUND', 'Trip was not found');
  }

  const member = trip.members.find((m) => String(m.userId) === String(userId));
  if (!member) {
    throw new AppError(403, 'TRIP_ACCESS_DENIED', 'You do not have access to this trip');
  }

  if (!allowedRoles.includes(member.role)) {
    throw new AppError(
      403,
      'TRIP_PERMISSION_DENIED',
      'Your role on this trip does not permit this action'
    );
  }

  if (!allowArchivedMutation && trip.status === TRIP_STATUSES.ARCHIVED) {
    throw new AppError(
      400,
      'TRIP_ARCHIVED',
      'Archived trips are read-only. Restore the trip to make changes.'
    );
  }

  return { trip, memberRole: member.role };
}

export function serializeTrip(trip, currentUserId = null, userMap = new Map()) {
  const doc = trip.toObject ? trip.toObject() : trip;
  const members = (doc.members || []).map((m) => {
    const uid = String(m.userId?._id || m.userId);
    const userInfo = m.userId?.name ? m.userId : userMap.get(uid);
    return {
      userId: uid,
      role: m.role,
      name: userInfo?.name || 'Traveler',
      email: userInfo?.email || '',
      addedAt: m.addedAt,
    };
  });

  const currentMember = currentUserId
    ? members.find((m) => m.userId === String(currentUserId))
    : null;

  const durationDays =
    doc.startDate && doc.endDate
      ? Math.max(
          1,
          Math.round(
            (normalizeUtcDate(doc.endDate).getTime() - normalizeUtcDate(doc.startDate).getTime()) /
              (1000 * 60 * 60 * 24)
          ) + 1
        )
      : 0;

  return {
    id: String(doc._id),
    tripCode: doc.tripCode,
    title: doc.title,
    description: doc.description || '',
    ownerId: String(doc.ownerId?._id || doc.ownerId),
    myRole: currentMember?.role || null,
    destinationIds: (doc.destinationIds || []).map((id) => String(id?._id || id)),
    destinations: doc.destinationSnapshots || [],
    originLocation: doc.originLocation || { city: '', country: '', label: '' },
    startDate: doc.startDate,
    endDate: doc.endDate,
    durationDays,
    travelerCount: doc.travelerCount,
    visibility: doc.visibility,
    status: doc.status,
    previousStatus: doc.previousStatus || null,
    budget: doc.budget || { estimatedTotal: 0, currency: 'USD', allocationPreferences: [] },
    travelPreferences: doc.travelPreferences || { styles: [], pace: 'BALANCED', accessibilityNotes: '' },
    coverImage: doc.coverImage || { url: '', publicId: '', altText: '' },
    members,
    archivedAt: doc.archivedAt || null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export function serializeActivity(act) {
  const doc = act.toObject ? act.toObject() : act;
  return {
    id: String(doc._id),
    tripId: String(doc.tripId),
    dayId: doc.dayId ? String(doc.dayId) : null,
    dayNumber: doc.dayNumber ?? null,
    isUnscheduledOutOfRange: Boolean(doc.isUnscheduledOutOfRange),
    title: doc.title,
    description: doc.description || '',
    activityType: doc.activityType,
    startTime: doc.startTime || null,
    endTime: doc.endTime || null,
    durationMinutes: doc.durationMinutes ?? null,
    locationName: doc.locationName || '',
    coordinates: doc.coordinates || { lat: null, lng: null },
    destinationId: doc.destinationId ? String(doc.destinationId) : null,
    attractionId: doc.attractionId ? String(doc.attractionId) : null,
    listingId: doc.listingId ? String(doc.listingId) : null,
    sourceSnapshot: doc.sourceSnapshot || { sourceType: 'CUSTOM' },
    customLocation: doc.customLocation || { address: '', city: '', country: '' },
    estimatedCost: Number(doc.estimatedCost || 0),
    currency: doc.currency || 'USD',
    notes: doc.notes || '',
    bookingReference: doc.bookingReference || '',
    status: doc.status || 'PENDING',
    priority: doc.priority || 'MEDIUM',
    coverImageUrl: doc.coverImageUrl || '',
    order: doc.order ?? 0,
    createdBy: String(doc.createdBy?._id || doc.createdBy),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

/**
 * Derives itinerary completion progress strictly from persisted activity statuses.
 * Never auto-completes the trip lifecycle status.
 */
export function computeItineraryProgress(activities = []) {
  const scheduled = (activities || []).filter((a) => !a.isUnscheduledOutOfRange);
  const totalActivities = scheduled.length;
  const completedActivities = scheduled.filter((a) => a.status === 'COMPLETED').length;
  const skippedActivities = scheduled.filter((a) => a.status === 'SKIPPED').length;
  const pendingActivities = totalActivities - completedActivities - skippedActivities;
  const completionPercent =
    totalActivities > 0 ? Math.round((completedActivities / totalActivities) * 100) : 0;

  return {
    totalActivities,
    completedActivities,
    skippedActivities,
    pendingActivities,
    completionPercent,
  };
}

/**
 * Deterministic itinerary validation & planning intelligence.
 * Differentiates between Error (invalid), Warning (unrealistic/conflict), and Info (observation).
 * Never fabricates distances or uses AI.
 */
export function validateTripItinerary({ trip, days = [], activities = [] }) {
  const errors = [];
  const warnings = [];
  const info = [];

  const scheduled = (activities || []).filter((a) => !a.isUnscheduledOutOfRange);
  const outOfRange = (activities || []).filter((a) => a.isUnscheduledOutOfRange);

  if (trip?.startDate && trip?.endDate && days.length === 0) {
    warnings.push({
      code: 'MISSING_ITINERARY_DAYS',
      severity: 'WARNING',
      message: 'Trip has travel dates set, but no itinerary days have been generated yet.',
    });
  }

  if (outOfRange.length > 0) {
    warnings.push({
      code: 'OUT_OF_RANGE_ACTIVITIES',
      severity: 'WARNING',
      message: `${outOfRange.length} ${outOfRange.length === 1 ? 'activity falls' : 'activities fall'} outside the current trip date range.`,
    });
  }

  // Group scheduled activities by dayId
  const byDay = new Map();
  for (const act of scheduled) {
    const key = String(act.dayId || '');
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(act);

    const s = parseTimeToMinutes(act.startTime);
    const e = parseTimeToMinutes(act.endTime);
    if (act.endTime && !act.startTime) {
      errors.push({
        code: 'MISSING_START_TIME',
        severity: 'ERROR',
        activityId: String(act._id || act.id),
        dayNumber: act.dayNumber ?? null,
        message: `Activity "${act.title}" has an end time without a start time.`,
      });
    } else if (s !== null && e !== null && e <= s) {
      errors.push({
        code: 'INVALID_TIME_RANGE',
        severity: 'ERROR',
        activityId: String(act._id || act.id),
        dayNumber: act.dayNumber ?? null,
        message: `Activity "${act.title}" has an end time that is not after its start time.`,
      });
    }

    if (act.durationMinutes !== null && act.durationMinutes !== undefined && act.durationMinutes <= 0) {
      errors.push({
        code: 'INVALID_DURATION',
        severity: 'ERROR',
        activityId: String(act._id || act.id),
        dayNumber: act.dayNumber ?? null,
        message: `Activity "${act.title}" has zero or negative duration.`,
      });
    }

    if (!act.locationName && !act.destinationId) {
      info.push({
        code: 'MISSING_LOCATION',
        severity: 'INFO',
        activityId: String(act._id || act.id),
        dayNumber: act.dayNumber ?? null,
        message: `Activity "${act.title}" has no location information.`,
      });
    }

    const lat = act.coordinates?.lat;
    const lng = act.coordinates?.lng;
    const hasCoords =
      typeof lat === 'number' &&
      typeof lng === 'number' &&
      Number.isFinite(lat) &&
      Number.isFinite(lng);
    if (!hasCoords) {
      info.push({
        code: 'MISSING_COORDINATES',
        severity: 'INFO',
        activityId: String(act._id || act.id),
        dayNumber: act.dayNumber ?? null,
        message: `Activity "${act.title}" has no coordinates, so it cannot be displayed on the map.`,
      });
    }
  }

  for (const day of days) {
    const dayKey = String(day._id || day.id);
    const dayActs = byDay.get(dayKey) || [];

    if (dayActs.length > 6) {
      warnings.push({
        code: 'HIGH_ACTIVITY_DENSITY',
        severity: 'WARNING',
        dayId: dayKey,
        dayNumber: day.dayNumber,
        message: `Day ${day.dayNumber} has ${dayActs.length} scheduled activities, which may feel rushed.`,
      });
    }

    let totalDayMinutes = 0;
    for (let i = 0; i < dayActs.length; i += 1) {
      const a = dayActs[i];
      const aStart = parseTimeToMinutes(a.startTime);
      const aEnd =
        a.endTime && aStart !== null
          ? parseTimeToMinutes(a.endTime)
          : aStart !== null
            ? aStart + (a.durationMinutes || 30)
            : null;

      if (a.durationMinutes && a.durationMinutes > 0) {
        totalDayMinutes += a.durationMinutes;
      } else if (aStart !== null && aEnd !== null && aEnd > aStart) {
        totalDayMinutes += aEnd - aStart;
      }

      if (aStart === null || aEnd === null) continue;
      for (let j = i + 1; j < dayActs.length; j += 1) {
        const b = dayActs[j];
        const bStart = parseTimeToMinutes(b.startTime);
        const bEnd =
          b.endTime && bStart !== null
            ? parseTimeToMinutes(b.endTime)
            : bStart !== null
              ? bStart + (b.durationMinutes || 30)
              : null;
        if (bStart === null || bEnd === null) continue;

        const overlapMinutes = Math.min(aEnd, bEnd) - Math.max(aStart, bStart);
        if (overlapMinutes > 0) {
          warnings.push({
            code: 'TIME_OVERLAP',
            severity: 'WARNING',
            dayId: dayKey,
            dayNumber: day.dayNumber,
            activityIds: [String(a._id || a.id), String(b._id || b.id)],
            message: `Day ${day.dayNumber}: "${a.title}" and "${b.title}" overlap by ${overlapMinutes} minutes.`,
          });
        }
      }
    }

    if (totalDayMinutes > 540) {
      const hours = (totalDayMinutes / 60).toFixed(1).replace(/\.0$/, '');
      warnings.push({
        code: 'LONG_DAY',
        severity: 'WARNING',
        dayId: dayKey,
        dayNumber: day.dayNumber,
        message: `Day ${day.dayNumber} contains ${hours} hours of scheduled activities (more than 9 hours).`,
      });
    }
  }

  const tripCurrency = trip?.budget?.currency || 'USD';
  const budgetTotal = Number(trip?.budget?.estimatedTotal || 0);
  if (budgetTotal > 0) {
    const sameCurrencyTotal = scheduled
      .filter((a) => (a.currency || tripCurrency) === tripCurrency)
      .reduce((sum, a) => sum + Number(a.estimatedCost || 0), 0);
    if (sameCurrencyTotal > budgetTotal) {
      warnings.push({
        code: 'BUDGET_EXCEEDED',
        severity: 'WARNING',
        message: `Your estimated activity expenses (${tripCurrency} ${sameCurrencyTotal.toLocaleString()}) exceed your total trip budget (${tripCurrency} ${budgetTotal.toLocaleString()}).`,
      });
    }
  }

  return {
    errors,
    warnings,
    info,
    summary: {
      errorCount: errors.length,
      warningCount: warnings.length,
      infoCount: info.length,
      isValid: errors.length === 0,
    },
  };
}
