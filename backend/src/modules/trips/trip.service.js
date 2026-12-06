import { AppError } from '../../utils/AppError.js';
import { recordAuditLog } from '../audit/audit.service.js';
import { Destination, DESTINATION_STATUSES } from '../destinations/destination.model.js';
import { NOTIFICATION_TYPES } from '../notifications/notification.model.js';
import { createNotification } from '../notifications/notification.service.js';
import { User } from '../users/user.model.js';
import { ItineraryActivity } from './itineraryActivity.model.js';
import { ItineraryDay } from './itineraryDay.model.js';
import {
  TRIP_MEMBER_ROLES,
  TRIP_STATUSES,
  Trip,
} from './trip.model.js';
import { TripComment } from './tripComment.model.js';
import { TripInvitation } from './tripInvitation.model.js';
import {
  computeItineraryProgress,
  enumerateUtcDates,
  formatDateKey,
  generateTripCode,
  loadTripWithAccess,
  normalizeUtcDate,
  serializeActivity,
  serializeTrip,
  validateTripItinerary,
  withOptionalTransaction,
} from './trip.helpers.js';

async function resolvePublishedDestinations(destinationIds = []) {
  if (!destinationIds || destinationIds.length === 0) return [];
  const uniqueIds = Array.from(new Set(destinationIds.map(String)));
  const docs = await Destination.find({
    _id: { $in: uniqueIds },
    status: DESTINATION_STATUSES.PUBLISHED,
  })
    .select('name slug country cityLocality coverImage status')
    .lean();

  if (docs.length !== uniqueIds.length) {
    throw new AppError(
      400,
      'INVALID_DESTINATION',
      'All selected destinations must exist and be published.'
    );
  }

  return docs.map((d) => ({
    destinationId: d._id,
    name: d.name,
    slug: d.slug,
    country: d.country || '',
    cityLocality: d.cityLocality || '',
    coverImageUrl: d.coverImage?.url || '',
  }));
}

async function buildUserMap(trips) {
  const userIds = new Set();
  for (const t of trips) {
    for (const m of t.members || []) {
      userIds.add(String(m.userId));
    }
  }
  if (userIds.size === 0) return new Map();
  const users = await User.find({ _id: { $in: Array.from(userIds) } })
    .select('name email')
    .lean();
  return new Map(users.map((u) => [String(u._id), u]));
}

async function reconcileItineraryDays({ trip, startDate, endDate, session }) {
  const opts = session ? { session } : {};
  if (!startDate || !endDate) {
    return { generatedDays: 0, outOfRangeActivitiesCount: 0 };
  }

  const targetDates = enumerateUtcDates(startDate, endDate);
  const targetByKey = new Map(targetDates.map((d, idx) => [formatDateKey(d), { date: d, dayNumber: idx + 1 }]));

  const existingDays = await ItineraryDay.find({ tripId: trip._id }, null, opts).lean();
  const existingByKey = new Map(existingDays.map((d) => [formatDateKey(d.date), d]));

  const outOfRangeDayIds = [];
  for (const day of existingDays) {
    const key = formatDateKey(day.date);
    if (!targetByKey.has(key)) {
      outOfRangeDayIds.push(day._id);
    }
  }

  let outOfRangeActivitiesCount = 0;
  if (outOfRangeDayIds.length > 0) {
    const res = await ItineraryActivity.updateMany(
      { tripId: trip._id, dayId: { $in: outOfRangeDayIds } },
      { $set: { dayId: null, dayNumber: null, isUnscheduledOutOfRange: true } },
      opts
    );
    outOfRangeActivitiesCount = res.modifiedCount || 0;
    await ItineraryDay.deleteMany({ _id: { $in: outOfRangeDayIds } }, opts);
  }

  // Temporarily offset dayNumbers on surviving days to avoid unique index collision during renumbering
  const survivingDays = existingDays.filter((d) => targetByKey.has(formatDateKey(d.date)));
  for (let i = 0; i < survivingDays.length; i += 1) {
    await ItineraryDay.updateOne(
      { _id: survivingDays[i]._id },
      { $set: { dayNumber: 1000 + i + 1 } },
      opts
    );
  }

  for (const [key, info] of targetByKey.entries()) {
    const existing = existingByKey.get(key);
    if (existing) {
      await ItineraryDay.updateOne(
        { _id: existing._id },
        {
          $set: {
            dayNumber: info.dayNumber,
            title: existing.title || `Day ${info.dayNumber}`,
          },
        },
        opts
      );
      await ItineraryActivity.updateMany(
        { tripId: trip._id, dayId: existing._id },
        { $set: { dayNumber: info.dayNumber, isUnscheduledOutOfRange: false } },
        opts
      );
    } else {
      await ItineraryDay.create(
        [
          {
            tripId: trip._id,
            dayNumber: info.dayNumber,
            date: info.date,
            title: `Day ${info.dayNumber}`,
          },
        ],
        opts
      );
    }
  }

  return {
    generatedDays: targetDates.length,
    outOfRangeActivitiesCount,
  };
}

export async function calculateTripBudgetSummary(trip) {
  const activities = await ItineraryActivity.find({ tripId: trip._id })
    .select('estimatedCost currency isUnscheduledOutOfRange')
    .lean();

  const tripCurrency = trip.budget?.currency || 'USD';
  const estimatedTotal = Number(trip.budget?.estimatedTotal || 0);

  let matchingCurrencyTotal = 0;
  const otherBuckets = new Map();

  for (const act of activities) {
    const cost = Number(act.estimatedCost || 0);
    if (cost <= 0) continue;
    const actCurrency = (act.currency || tripCurrency).toUpperCase();
    if (actCurrency === tripCurrency) {
      matchingCurrencyTotal += cost;
    } else {
      const prev = otherBuckets.get(actCurrency) || { currency: actCurrency, total: 0, count: 0 };
      prev.total += cost;
      prev.count += 1;
      otherBuckets.set(actCurrency, prev);
    }
  }

  matchingCurrencyTotal = Math.round(matchingCurrencyTotal * 100) / 100;
  const remainingEstimatedBudget = Math.round((estimatedTotal - matchingCurrencyTotal) * 100) / 100;
  const utilizationPercent =
    estimatedTotal > 0 ? Math.round((matchingCurrencyTotal / estimatedTotal) * 1000) / 10 : 0;

  return {
    currency: tripCurrency,
    estimatedTotal,
    totalEstimatedActivityCost: matchingCurrencyTotal,
    remainingEstimatedBudget,
    utilizationPercent,
    isOverBudget: estimatedTotal > 0 && matchingCurrencyTotal > estimatedTotal,
    hasMixedCurrencies: otherBuckets.size > 0,
    otherCurrencyTotals: Array.from(otherBuckets.values()).map((b) => ({
      currency: b.currency,
      total: Math.round(b.total * 100) / 100,
      count: b.count,
    })),
    allocationPreferences: trip.budget?.allocationPreferences || [],
    costDisclaimer:
      'All amounts reflect estimated planning figures only and are not confirmed bookings or actual expenses.',
  };
}

export async function createTrip({ userId, userRole, payload, requestId }) {
  const destinationSnapshots = await resolvePublishedDestinations(payload.destinationIds);
  const startDate = normalizeUtcDate(payload.startDate);
  const endDate = normalizeUtcDate(payload.endDate);

  if (startDate && endDate && endDate < startDate) {
    throw new AppError(400, 'INVALID_DATE_RANGE', 'End date cannot precede start date.');
  }

  const coverImage =
    payload.coverImage?.url
      ? payload.coverImage
      : destinationSnapshots[0]?.coverImageUrl
        ? {
            url: destinationSnapshots[0].coverImageUrl,
            publicId: '',
            altText: destinationSnapshots[0].name,
          }
        : { url: '', publicId: '', altText: '' };

  const created = await withOptionalTransaction(async (session) => {
    const opts = session ? { session } : {};
    const [trip] = await Trip.create(
      [
        {
          tripCode: generateTripCode(),
          title: payload.title,
          description: payload.description || '',
          ownerId: userId,
          destinationIds: destinationSnapshots.map((d) => d.destinationId),
          destinationSnapshots,
          originLocation: payload.originLocation || {},
          startDate,
          endDate,
          travelerCount: payload.travelerCount ?? 1,
          visibility: payload.visibility || 'PRIVATE',
          status: payload.status || TRIP_STATUSES.PLANNING,
          budget: payload.budget || { estimatedTotal: 0, currency: 'USD', allocationPreferences: [] },
          travelPreferences: payload.travelPreferences || {
            styles: [],
            pace: 'BALANCED',
            accessibilityNotes: '',
          },
          coverImage,
          members: [{ userId, role: TRIP_MEMBER_ROLES.OWNER, addedAt: new Date(), addedBy: userId }],
        },
      ],
      opts
    );

    if (startDate && endDate) {
      await reconcileItineraryDays({ trip, startDate, endDate, session });
    }
    return trip;
  });

  await recordAuditLog({
    actorId: userId,
    actorRole: userRole,
    action: 'TRIP_CREATED',
    entityType: 'TRIP',
    entityId: String(created._id),
    changedFields: ['title', 'status', 'startDate', 'endDate'],
    metadata: { tripCode: created.tripCode, status: created.status },
    requestId,
  });

  const userMap = await buildUserMap([created]);
  return serializeTrip(created, userId, userMap);
}

export async function listMyTrips({ userId, query }) {
  const { page = 1, limit = 12, search, status, timeframe, sort = 'updated_desc' } = query;
  const baseFilter = { 'members.userId': userId };
  const filter = { ...baseFilter };

  const now = normalizeUtcDate(new Date());

  if (status) {
    filter.status = status;
  } else if (timeframe === 'ARCHIVED') {
    filter.status = TRIP_STATUSES.ARCHIVED;
  } else if (timeframe === 'DRAFT') {
    filter.status = TRIP_STATUSES.DRAFT;
  } else if (timeframe === 'COMPLETED') {
    filter.status = TRIP_STATUSES.COMPLETED;
  } else if (timeframe === 'IN_PROGRESS') {
    filter.status = { $in: [TRIP_STATUSES.PLANNING, TRIP_STATUSES.READY] };
    filter.startDate = { $lte: now };
    filter.endDate = { $gte: now };
  } else if (timeframe === 'UPCOMING') {
    filter.status = { $in: [TRIP_STATUSES.PLANNING, TRIP_STATUSES.READY] };
    filter.startDate = { $gt: now };
  } else if (timeframe !== 'ALL') {
    filter.status = { $ne: TRIP_STATUSES.ARCHIVED };
  }

  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [
      { title: regex },
      { description: regex },
      { tripCode: regex },
      { 'originLocation.label': regex },
      { 'destinationSnapshots.name': regex },
      { 'destinationSnapshots.country': regex },
    ];
  }

  const sortMap = {
    updated_desc: { updatedAt: -1 },
    start_asc: { startDate: 1, updatedAt: -1 },
    start_desc: { startDate: -1, updatedAt: -1 },
    created_desc: { createdAt: -1 },
  };

  const skip = (page - 1) * limit;
  const [trips, total, allUserTrips] = await Promise.all([
    Trip.find(filter)
      .sort(sortMap[sort] || sortMap.updated_desc)
      .skip(skip)
      .limit(limit)
      .lean(),
    Trip.countDocuments(filter),
    Trip.find(baseFilter).select('status startDate endDate').lean(),
  ]);

  const counts = {
    all: allUserTrips.filter((t) => t.status !== TRIP_STATUSES.ARCHIVED).length,
    upcoming: 0,
    inProgress: 0,
    completed: 0,
    draft: 0,
    archived: 0,
  };

  for (const t of allUserTrips) {
    if (t.status === TRIP_STATUSES.ARCHIVED) {
      counts.archived += 1;
    } else if (t.status === TRIP_STATUSES.DRAFT) {
      counts.draft += 1;
    } else if (t.status === TRIP_STATUSES.COMPLETED) {
      counts.completed += 1;
    } else if (
      (t.status === TRIP_STATUSES.PLANNING || t.status === TRIP_STATUSES.READY) &&
      t.startDate &&
      t.endDate
    ) {
      const s = normalizeUtcDate(t.startDate);
      const e = normalizeUtcDate(t.endDate);
      if (s <= now && e >= now) counts.inProgress += 1;
      else if (s > now) counts.upcoming += 1;
    }
  }

  const userMap = await buildUserMap(trips);
  return {
    items: trips.map((t) => serializeTrip(t, userId, userMap)),
    counts,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getTripDetails({ tripId, userId }) {
  const { trip } = await loadTripWithAccess(
    tripId,
    userId,
    [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER],
    { allowArchivedMutation: true }
  );

  const [userMap, days, activities, budgetSummary, commentCount] = await Promise.all([
    buildUserMap([trip]),
    ItineraryDay.find({ tripId: trip._id }).sort({ dayNumber: 1 }).lean(),
    ItineraryActivity.find({ tripId: trip._id }).sort({ dayNumber: 1, order: 1 }).lean(),
    calculateTripBudgetSummary(trip),
    TripComment.countDocuments({ tripId: trip._id }),
  ]);

  const scheduledActivities = activities.filter((a) => !a.isUnscheduledOutOfRange);
  const outOfRangeActivities = activities.filter((a) => a.isUnscheduledOutOfRange);
  const progress = computeItineraryProgress(activities);
  const validation = validateTripItinerary({ trip, days, activities });

  return {
    trip: serializeTrip(trip, userId, userMap),
    budgetSummary,
    progress,
    validation,
    itinerarySummary: {
      totalDays: days.length,
      totalActivities: scheduledActivities.length,
      outOfRangeActivitiesCount: outOfRangeActivities.length,
      upcomingActivities: scheduledActivities.slice(0, 5).map(serializeActivity),
    },
    commentCount,
  };
}

export async function updateTrip({ tripId, userId, userRole, payload, requestId }) {
  const { trip } = await loadTripWithAccess(tripId, userId, [TRIP_MEMBER_ROLES.OWNER]);

  const nextStart =
    payload.startDate !== undefined ? normalizeUtcDate(payload.startDate) : normalizeUtcDate(trip.startDate);
  const nextEnd =
    payload.endDate !== undefined ? normalizeUtcDate(payload.endDate) : normalizeUtcDate(trip.endDate);

  if (nextStart && nextEnd && nextEnd < nextStart) {
    throw new AppError(400, 'INVALID_DATE_RANGE', 'End date cannot precede start date.');
  }

  const nextStatus = payload.status || trip.status;
  if (nextStatus !== TRIP_STATUSES.DRAFT && (!nextStart || !nextEnd)) {
    throw new AppError(
      400,
      'DATES_REQUIRED',
      'Start date and end date are required for non-draft trips.'
    );
  }

  let destinationSnapshots = trip.destinationSnapshots;
  if (payload.destinationIds !== undefined) {
    destinationSnapshots = await resolvePublishedDestinations(payload.destinationIds);
    trip.destinationIds = destinationSnapshots.map((d) => d.destinationId);
    trip.destinationSnapshots = destinationSnapshots;
  }

  const changedFields = [];
  const datesChanged =
    String(nextStart?.toISOString() || '') !== String(normalizeUtcDate(trip.startDate)?.toISOString() || '') ||
    String(nextEnd?.toISOString() || '') !== String(normalizeUtcDate(trip.endDate)?.toISOString() || '');

  if (payload.title !== undefined && payload.title !== trip.title) {
    trip.title = payload.title;
    changedFields.push('title');
  }
  if (payload.description !== undefined) {
    trip.description = payload.description;
    changedFields.push('description');
  }
  if (payload.originLocation !== undefined) {
    trip.originLocation = { ...trip.originLocation?.toObject?.(), ...payload.originLocation };
    changedFields.push('originLocation');
  }
  if (payload.startDate !== undefined) {
    trip.startDate = nextStart;
    changedFields.push('startDate');
  }
  if (payload.endDate !== undefined) {
    trip.endDate = nextEnd;
    changedFields.push('endDate');
  }
  if (payload.travelerCount !== undefined) {
    trip.travelerCount = payload.travelerCount;
    changedFields.push('travelerCount');
  }
  if (payload.visibility !== undefined) {
    trip.visibility = payload.visibility;
    changedFields.push('visibility');
  }
  if (payload.status !== undefined) {
    trip.status = payload.status;
    changedFields.push('status');
  }
  if (payload.budget !== undefined) {
    trip.budget = {
      estimatedTotal: payload.budget.estimatedTotal ?? trip.budget.estimatedTotal,
      currency: payload.budget.currency ?? trip.budget.currency,
      allocationPreferences:
        payload.budget.allocationPreferences ?? trip.budget.allocationPreferences,
    };
    changedFields.push('budget');
  }
  if (payload.travelPreferences !== undefined) {
    trip.travelPreferences = {
      styles: payload.travelPreferences.styles ?? trip.travelPreferences.styles,
      pace: payload.travelPreferences.pace ?? trip.travelPreferences.pace,
      accessibilityNotes:
        payload.travelPreferences.accessibilityNotes ?? trip.travelPreferences.accessibilityNotes,
    };
    changedFields.push('travelPreferences');
  }
  if (payload.coverImage !== undefined) {
    trip.coverImage = payload.coverImage;
    changedFields.push('coverImage');
  }

  const reconciliation = await withOptionalTransaction(async (session) => {
    const opts = session ? { session } : {};
    await trip.save(opts);
    if (nextStart && nextEnd && (datesChanged || payload.status !== undefined)) {
      return reconcileItineraryDays({ trip, startDate: nextStart, endDate: nextEnd, session });
    }
    return { generatedDays: 0, outOfRangeActivitiesCount: 0 };
  });

  if (datesChanged || changedFields.includes('status') || changedFields.includes('title')) {
    const otherMembers = trip.members.filter((m) => String(m.userId) !== String(userId));
    await Promise.all(
      otherMembers.map((m) =>
        createNotification({
          userId: m.userId,
          type: NOTIFICATION_TYPES.TRIP_DETAILS_UPDATED,
          title: `Trip updated: ${trip.title}`,
          message: datesChanged
            ? `Travel dates or details were updated for "${trip.title}". Check your itinerary for any schedule adjustments.`
            : `Trip details were updated for "${trip.title}".`,
          entityType: 'TRIP',
          entityId: String(trip._id),
          linkRoute: `/customer/trips/${trip._id}`,
          sendEmail: false,
        })
      )
    );
  }

  await recordAuditLog({
    actorId: userId,
    actorRole: userRole,
    action: 'TRIP_UPDATED',
    entityType: 'TRIP',
    entityId: String(trip._id),
    changedFields,
    metadata: { outOfRangeActivitiesCount: reconciliation.outOfRangeActivitiesCount },
    requestId,
  });

  const userMap = await buildUserMap([trip]);
  return {
    trip: serializeTrip(trip, userId, userMap),
    reconciliation,
  };
}

export async function archiveTrip({ tripId, userId, userRole, requestId }) {
  const { trip } = await loadTripWithAccess(tripId, userId, [TRIP_MEMBER_ROLES.OWNER]);
  trip.previousStatus = trip.status;
  trip.status = TRIP_STATUSES.ARCHIVED;
  trip.archivedAt = new Date();
  await trip.save();

  await recordAuditLog({
    actorId: userId,
    actorRole: userRole,
    action: 'TRIP_ARCHIVED',
    entityType: 'TRIP',
    entityId: String(trip._id),
    changedFields: ['status', 'archivedAt'],
    requestId,
  });

  const userMap = await buildUserMap([trip]);
  return serializeTrip(trip, userId, userMap);
}

export async function restoreTrip({ tripId, userId, userRole, requestId }) {
  const { trip } = await loadTripWithAccess(tripId, userId, [TRIP_MEMBER_ROLES.OWNER], {
    allowArchivedMutation: true,
  });

  if (trip.status !== TRIP_STATUSES.ARCHIVED) {
    throw new AppError(400, 'TRIP_NOT_ARCHIVED', 'Only archived trips can be restored.');
  }

  const restoredStatus =
    trip.previousStatus && trip.previousStatus !== TRIP_STATUSES.ARCHIVED
      ? trip.previousStatus
      : trip.startDate && trip.endDate
        ? TRIP_STATUSES.PLANNING
        : TRIP_STATUSES.DRAFT;

  trip.status = restoredStatus;
  trip.previousStatus = null;
  trip.archivedAt = null;
  await trip.save();

  await recordAuditLog({
    actorId: userId,
    actorRole: userRole,
    action: 'TRIP_RESTORED',
    entityType: 'TRIP',
    entityId: String(trip._id),
    changedFields: ['status', 'archivedAt'],
    requestId,
  });

  const userMap = await buildUserMap([trip]);
  return serializeTrip(trip, userId, userMap);
}

export async function deleteTrip({ tripId, userId, userRole, requestId }) {
  const { trip } = await loadTripWithAccess(tripId, userId, [TRIP_MEMBER_ROLES.OWNER], {
    allowArchivedMutation: true,
  });

  await withOptionalTransaction(async (session) => {
    const opts = session ? { session } : {};
    await Promise.all([
      ItineraryActivity.deleteMany({ tripId: trip._id }, opts),
      ItineraryDay.deleteMany({ tripId: trip._id }, opts),
      TripInvitation.deleteMany({ tripId: trip._id }, opts),
      TripComment.deleteMany({ tripId: trip._id }, opts),
      Trip.deleteOne({ _id: trip._id }, opts),
    ]);
  });

  await recordAuditLog({
    actorId: userId,
    actorRole: userRole,
    action: 'TRIP_DELETED',
    entityType: 'TRIP',
    entityId: String(tripId),
    metadata: { tripCode: trip.tripCode, title: trip.title },
    requestId,
  });

  return { deletedTripId: String(tripId) };
}

export async function getBudgetSummary({ tripId, userId }) {
  const { trip } = await loadTripWithAccess(
    tripId,
    userId,
    [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER],
    { allowArchivedMutation: true }
  );
  return calculateTripBudgetSummary(trip);
}

export async function updateTripBudget({ tripId, userId, payload }) {
  const { trip } = await loadTripWithAccess(tripId, userId, [TRIP_MEMBER_ROLES.OWNER]);
  trip.budget = {
    estimatedTotal: payload.estimatedTotal,
    currency: payload.currency,
    allocationPreferences:
      payload.allocationPreferences !== undefined
        ? payload.allocationPreferences
        : trip.budget?.allocationPreferences || [],
  };
  await trip.save();
  return calculateTripBudgetSummary(trip);
}

export async function duplicateTrip({ tripId, userId, userRole, requestId }) {
  const { trip } = await loadTripWithAccess(
    tripId,
    userId,
    [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER],
    { allowArchivedMutation: true }
  );

  const [days, activities] = await Promise.all([
    ItineraryDay.find({ tripId: trip._id }).sort({ dayNumber: 1 }).lean(),
    ItineraryActivity.find({ tripId: trip._id }).sort({ order: 1, createdAt: 1 }).lean(),
  ]);

  const duplicated = await withOptionalTransaction(async (session) => {
    const opts = session ? { session } : {};
    const [newTrip] = await Trip.create(
      [
        {
          tripCode: generateTripCode(),
          title: `${trip.title} (Copy)`.slice(0, 160),
          description: trip.description || '',
          ownerId: userId,
          destinationIds: trip.destinationIds || [],
          destinationSnapshots: trip.destinationSnapshots || [],
          originLocation: trip.originLocation || {},
          startDate: trip.startDate || null,
          endDate: trip.endDate || null,
          travelerCount: trip.travelerCount ?? 1,
          visibility: 'PRIVATE',
          status: TRIP_STATUSES.DRAFT,
          budget: trip.budget || { estimatedTotal: 0, currency: 'USD', allocationPreferences: [] },
          travelPreferences: trip.travelPreferences || {
            styles: [],
            pace: 'BALANCED',
            accessibilityNotes: '',
          },
          coverImage: trip.coverImage || { url: '', publicId: '', altText: '' },
          members: [{ userId, role: TRIP_MEMBER_ROLES.OWNER, addedAt: new Date(), addedBy: userId }],
        },
      ],
      opts
    );

    const dayIdMap = new Map();
    if (days.length > 0) {
      const dayDocs = await ItineraryDay.insertMany(
        days.map((d) => ({
          tripId: newTrip._id,
          dayNumber: d.dayNumber,
          date: d.date,
          title: d.title || '',
          description: d.description || '',
          notes: d.notes || '',
        })),
        opts
      );
      days.forEach((oldDay, idx) => {
        dayIdMap.set(String(oldDay._id), dayDocs[idx]._id);
      });
    }

    if (activities.length > 0) {
      await ItineraryActivity.insertMany(
        activities.map((a) => ({
          tripId: newTrip._id,
          dayId: a.dayId ? dayIdMap.get(String(a.dayId)) || null : null,
          dayNumber: a.dayNumber ?? null,
          isUnscheduledOutOfRange: Boolean(a.isUnscheduledOutOfRange),
          title: a.title,
          description: a.description || '',
          activityType: a.activityType || 'CUSTOM',
          startTime: a.startTime || null,
          endTime: a.endTime || null,
          durationMinutes: a.durationMinutes ?? null,
          locationName: a.locationName || '',
          coordinates: a.coordinates || { lat: null, lng: null },
          destinationId: a.destinationId || null,
          listingId: a.listingId || null,
          sourceSnapshot: a.sourceSnapshot || { sourceType: 'CUSTOM' },
          customLocation: a.customLocation || { address: '', city: '', country: '' },
          estimatedCost: a.estimatedCost ?? 0,
          currency: a.currency || trip.budget?.currency || 'USD',
          notes: a.notes || '',
          bookingReference: a.bookingReference || '',
          status: 'PENDING',
          priority: a.priority || 'MEDIUM',
          coverImageUrl: a.coverImageUrl || '',
          order: a.order ?? 0,
          createdBy: userId,
        })),
        opts
      );
    }

    return newTrip;
  });

  await recordAuditLog({
    actorId: userId,
    actorRole: userRole,
    action: 'TRIP_DUPLICATED',
    entityType: 'TRIP',
    entityId: String(duplicated._id),
    changedFields: ['title', 'status'],
    metadata: { sourceTripId: String(trip._id), tripCode: duplicated.tripCode },
    requestId,
  });

  const userMap = await buildUserMap([duplicated]);
  return serializeTrip(duplicated, userId, userMap);
}

export { reconcileItineraryDays };
