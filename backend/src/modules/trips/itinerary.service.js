import { AppError } from '../../utils/AppError.js';
import { Destination, DESTINATION_STATUSES } from '../destinations/destination.model.js';
import {
  LISTING_STATUSES,
  MarketplaceListing,
} from '../marketplace/marketplaceListing.model.js';
import { NOTIFICATION_TYPES } from '../notifications/notification.model.js';
import { createNotification } from '../notifications/notification.service.js';
import { ItineraryActivity } from './itineraryActivity.model.js';
import { ItineraryDay } from './itineraryDay.model.js';
import { TRIP_MEMBER_ROLES } from './trip.model.js';
import {
  computeDurationMinutes,
  computeItineraryProgress,
  detectTimeConflicts,
  loadTripWithAccess,
  serializeActivity,
  validateTripItinerary,
  withOptionalTransaction,
} from './trip.helpers.js';
import { reconcileItineraryDays } from './trip.service.js';

async function notifyItineraryChange({ trip, actorId, title, message }) {
  const recipients = trip.members.filter((m) => String(m.userId) !== String(actorId));
  await Promise.all(
    recipients.map((m) =>
      createNotification({
        userId: m.userId,
        type: NOTIFICATION_TYPES.TRIP_ITINERARY_UPDATED,
        title,
        message,
        entityType: 'Trip',
        entityId: String(trip._id),
        linkRoute: `/customer/trips/${trip._id}/itinerary`,
        sendEmail: false,
      })
    )
  );
}

export async function getItinerary({ tripId, userId }) {
  const { trip, memberRole } = await loadTripWithAccess(
    tripId,
    userId,
    [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER],
    { allowArchivedMutation: true }
  );

  const [days, activities] = await Promise.all([
    ItineraryDay.find({ tripId: trip._id }).sort({ dayNumber: 1 }).lean(),
    ItineraryActivity.find({ tripId: trip._id }).sort({ order: 1, createdAt: 1 }).lean(),
  ]);

  const byDay = new Map();
  const unscheduledOutOfRange = [];

  for (const act of activities) {
    const serialized = serializeActivity(act);
    if (act.isUnscheduledOutOfRange || !act.dayId) {
      unscheduledOutOfRange.push(serialized);
    } else {
      const key = String(act.dayId);
      if (!byDay.has(key)) byDay.set(key, []);
      byDay.get(key).push(serialized);
    }
  }

  const enrichedDays = days.map((d) => {
    const dayActs = byDay.get(String(d._id)) || [];
    return {
      id: String(d._id),
      tripId: String(d.tripId),
      dayNumber: d.dayNumber,
      date: d.date,
      title: d.title || `Day ${d.dayNumber}`,
      description: d.description || '',
      notes: d.notes || '',
      activities: dayActs,
      activityCount: dayActs.length,
    };
  });

  const progress = computeItineraryProgress(activities);
  const validation = validateTripItinerary({ trip, days, activities });

  return {
    tripId: String(trip._id),
    myRole: memberRole,
    days: enrichedDays,
    unscheduledOutOfRange,
    progress,
    validation,
  };
}

export async function generateItineraryDays({ tripId, userId }) {
  const { trip } = await loadTripWithAccess(tripId, userId, [
    TRIP_MEMBER_ROLES.OWNER,
    TRIP_MEMBER_ROLES.EDITOR,
  ]);

  if (!trip.startDate || !trip.endDate) {
    throw new AppError(
      400,
      'DATES_REQUIRED',
      'Set trip start and end dates before generating itinerary days.'
    );
  }

  const reconciliation = await withOptionalTransaction(async (session) =>
    reconcileItineraryDays({
      trip,
      startDate: trip.startDate,
      endDate: trip.endDate,
      session,
    })
  );

  const itinerary = await getItinerary({ tripId, userId });
  return {
    ...itinerary,
    reconciliation,
  };
}

export async function updateItineraryDay({ tripId, dayId, userId, payload }) {
  await loadTripWithAccess(tripId, userId, [
    TRIP_MEMBER_ROLES.OWNER,
    TRIP_MEMBER_ROLES.EDITOR,
  ]);

  const day = await ItineraryDay.findOne({ _id: dayId, tripId });
  if (!day) {
    throw new AppError(404, 'ITINERARY_DAY_NOT_FOUND', 'Itinerary day not found for this trip');
  }

  if (payload.title !== undefined) day.title = payload.title;
  if (payload.description !== undefined) day.description = payload.description;
  if (payload.notes !== undefined) day.notes = payload.notes;
  await day.save();

  return {
    id: String(day._id),
    tripId: String(day.tripId),
    dayNumber: day.dayNumber,
    date: day.date,
    title: day.title,
    description: day.description,
    notes: day.notes,
  };
}

async function resolveActivitySource({ destinationId, listingId, trip }) {
  if (destinationId && listingId) {
    throw new AppError(
      400,
      'INVALID_ACTIVITY_SOURCE',
      'Specify either a destination or a marketplace listing, not both.'
    );
  }

  if (destinationId) {
    const dest = await Destination.findOne({
      _id: destinationId,
      status: DESTINATION_STATUSES.PUBLISHED,
    }).lean();
    if (!dest) {
      throw new AppError(
        400,
        'DESTINATION_NOT_PUBLISHED',
        'Only published destinations can be added to an itinerary.'
      );
    }

    // Also link destination to trip if not already linked
    const alreadyLinked = (trip.destinationIds || []).some(
      (id) => String(id) === String(dest._id)
    );
    if (!alreadyLinked) {
      trip.destinationIds.push(dest._id);
      trip.destinationSnapshots.push({
        destinationId: dest._id,
        name: dest.name,
        slug: dest.slug,
        country: dest.country || '',
        cityLocality: dest.cityLocality || '',
        coverImageUrl: dest.coverImage?.url || '',
      });
      await trip.save();
    }

    return {
      destinationId: dest._id,
      listingId: null,
      locationName: [dest.cityLocality, dest.country].filter(Boolean).join(', ') || dest.name,
      coordinates:
        typeof dest.latitude === 'number' && typeof dest.longitude === 'number'
          ? { lat: dest.latitude, lng: dest.longitude }
          : typeof dest.coordinates?.latitude === 'number' &&
              typeof dest.coordinates?.longitude === 'number'
            ? { lat: dest.coordinates.latitude, lng: dest.coordinates.longitude }
            : { lat: null, lng: null },
      sourceSnapshot: {
        sourceType: 'DESTINATION',
        title: dest.name,
        subtitle: dest.shortDescription || '',
        country: dest.country || '',
        city: dest.cityLocality || '',
        category: dest.destinationType || '',
        slug: dest.slug,
        coverImageUrl: dest.coverImage?.url || '',
        disclaimer: '',
      },
    };
  }

  if (listingId) {
    const listing = await MarketplaceListing.findOne({
      _id: listingId,
      status: LISTING_STATUSES.PUBLISHED,
    }).lean();
    if (!listing) {
      throw new AppError(
        400,
        'LISTING_NOT_PUBLISHED',
        'Only published marketplace listings can be added to an itinerary.'
      );
    }

    return {
      destinationId: listing.destinationId || null,
      listingId: listing._id,
      locationName:
        listing.serviceLocation?.meetingPoint ||
        [listing.serviceLocation?.city, listing.serviceLocation?.country].filter(Boolean).join(', '),
      coordinates: { lat: null, lng: null },
      defaultEstimatedCost: listing.pricing?.amount ?? 0,
      defaultCurrency: listing.pricing?.currency || trip.budget?.currency || 'USD',
      sourceSnapshot: {
        sourceType: 'LISTING',
        title: listing.title,
        subtitle: listing.shortDescription || '',
        country: listing.serviceLocation?.country || '',
        city: listing.serviceLocation?.city || '',
        category: listing.category || '',
        slug: listing.slug,
        coverImageUrl: listing.coverImage?.url || '',
        pricingAmount: listing.pricing?.amount ?? null,
        pricingCurrency: listing.pricing?.currency || '',
        pricingUnit: listing.pricing?.unit || '',
        pricingType: listing.pricing?.pricingType || '',
        disclaimer: 'Planning entry only — not a confirmed booking or real-time availability.',
      },
    };
  }

  return {
    destinationId: null,
    listingId: null,
    sourceSnapshot: { sourceType: 'CUSTOM' },
  };
}

export async function addActivity({ tripId, userId, payload }) {
  const { trip } = await loadTripWithAccess(tripId, userId, [
    TRIP_MEMBER_ROLES.OWNER,
    TRIP_MEMBER_ROLES.EDITOR,
  ]);

  const day = await ItineraryDay.findOne({ _id: payload.dayId, tripId: trip._id });
  if (!day) {
    throw new AppError(
      400,
      'INVALID_ITINERARY_DAY',
      'Target itinerary day does not belong to this trip.'
    );
  }

  const sourceInfo = await resolveActivitySource({
    destinationId: payload.destinationId,
    listingId: payload.listingId,
    trip,
  });

  const existingDayActivities = await ItineraryActivity.find({
    tripId: trip._id,
    dayId: day._id,
  })
    .sort({ order: 1 })
    .lean();

  const durationMinutes = computeDurationMinutes(
    payload.startTime,
    payload.endTime,
    payload.durationMinutes ?? null
  );

  const conflicts = detectTimeConflicts(
    {
      startTime: payload.startTime || null,
      endTime: payload.endTime || null,
      durationMinutes,
    },
    existingDayActivities
  );

  const maxOrder = existingDayActivities.reduce((max, a) => Math.max(max, a.order ?? 0), -1);

  const activity = await ItineraryActivity.create({
    tripId: trip._id,
    dayId: day._id,
    dayNumber: day.dayNumber,
    isUnscheduledOutOfRange: false,
    title: payload.title,
    description: payload.description || '',
    activityType: payload.activityType || 'CUSTOM',
    startTime: payload.startTime || null,
    endTime: payload.endTime || null,
    durationMinutes,
    locationName: payload.locationName || sourceInfo.locationName || '',
    coordinates: payload.coordinates || sourceInfo.coordinates || { lat: null, lng: null },
    destinationId: sourceInfo.destinationId,
    listingId: sourceInfo.listingId,
    sourceSnapshot: sourceInfo.sourceSnapshot,
    customLocation: payload.customLocation || { address: '', city: '', country: '' },
    estimatedCost:
      payload.estimatedCost !== undefined
        ? payload.estimatedCost
        : (sourceInfo.defaultEstimatedCost ?? 0),
    currency: payload.currency || sourceInfo.defaultCurrency || trip.budget?.currency || 'USD',
    notes: payload.notes || '',
    priority: payload.priority || 'MEDIUM',
    coverImageUrl: payload.coverImageUrl || sourceInfo.sourceSnapshot?.coverImageUrl || '',
    order: maxOrder + 1,
    createdBy: userId,
  });

  await notifyItineraryChange({
    trip,
    actorId: userId,
    title: `Activity added to ${trip.title}`,
    message: `"${activity.title}" was added to Day ${day.dayNumber}.`,
  });

  const warnings =
    conflicts.length > 0
      ? [
          `Time conflict detected with ${conflicts.map((c) => `"${c.title}" (${c.startTime})`).join(', ')}.`,
        ]
      : [];

  return {
    activity: serializeActivity(activity),
    conflicts,
    warnings,
  };
}

export async function updateActivity({ tripId, activityId, userId, payload }) {
  const { trip } = await loadTripWithAccess(tripId, userId, [
    TRIP_MEMBER_ROLES.OWNER,
    TRIP_MEMBER_ROLES.EDITOR,
  ]);

  const activity = await ItineraryActivity.findOne({ _id: activityId, tripId: trip._id });
  if (!activity) {
    throw new AppError(404, 'ACTIVITY_NOT_FOUND', 'Itinerary activity not found for this trip');
  }

  const nextStart = payload.startTime !== undefined ? payload.startTime : activity.startTime;
  const nextEnd = payload.endTime !== undefined ? payload.endTime : activity.endTime;

  if (nextEnd && !nextStart) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Start time is required when end time is set.');
  }
  if (nextStart && nextEnd && nextEnd <= nextStart) {
    throw new AppError(400, 'VALIDATION_ERROR', 'End time must be after start time.');
  }

  if (payload.title !== undefined) activity.title = payload.title;
  if (payload.description !== undefined) activity.description = payload.description;
  if (payload.activityType !== undefined) activity.activityType = payload.activityType;
  if (payload.startTime !== undefined) activity.startTime = payload.startTime;
  if (payload.endTime !== undefined) activity.endTime = payload.endTime;
  if (payload.locationName !== undefined) activity.locationName = payload.locationName;
  if (payload.coordinates !== undefined) activity.coordinates = payload.coordinates;
  if (payload.customLocation !== undefined) activity.customLocation = payload.customLocation;
  if (payload.estimatedCost !== undefined) activity.estimatedCost = payload.estimatedCost;
  if (payload.currency !== undefined) activity.currency = payload.currency;
  if (payload.notes !== undefined) activity.notes = payload.notes;
  if (payload.status !== undefined) activity.status = payload.status;
  if (payload.priority !== undefined) activity.priority = payload.priority;
  if (payload.coverImageUrl !== undefined) activity.coverImageUrl = payload.coverImageUrl;

  activity.durationMinutes = computeDurationMinutes(
    activity.startTime,
    activity.endTime,
    payload.durationMinutes !== undefined ? payload.durationMinutes : activity.durationMinutes
  );

  let conflicts = [];
  if (activity.dayId && activity.startTime) {
    const siblings = await ItineraryActivity.find({
      tripId: trip._id,
      dayId: activity.dayId,
    }).lean();
    conflicts = detectTimeConflicts(activity, siblings, activity._id);
  }

  await activity.save();

  await notifyItineraryChange({
    trip,
    actorId: userId,
    title: `Activity updated in ${trip.title}`,
    message: `"${activity.title}" was updated.`,
  });

  const warnings =
    conflicts.length > 0
      ? [
          `Time conflict detected with ${conflicts.map((c) => `"${c.title}" (${c.startTime})`).join(', ')}.`,
        ]
      : [];

  return {
    activity: serializeActivity(activity),
    conflicts,
    warnings,
  };
}

export async function deleteActivity({ tripId, activityId, userId }) {
  const { trip } = await loadTripWithAccess(tripId, userId, [
    TRIP_MEMBER_ROLES.OWNER,
    TRIP_MEMBER_ROLES.EDITOR,
  ]);

  const activity = await ItineraryActivity.findOne({ _id: activityId, tripId: trip._id });
  if (!activity) {
    throw new AppError(404, 'ACTIVITY_NOT_FOUND', 'Itinerary activity not found for this trip');
  }

  const deletedTitle = activity.title;
  const dayId = activity.dayId;

  await withOptionalTransaction(async (session) => {
    const opts = session ? { session } : {};
    await ItineraryActivity.deleteOne({ _id: activity._id }, opts);
    if (dayId) {
      const remaining = await ItineraryActivity.find({ tripId: trip._id, dayId }, null, opts)
        .sort({ order: 1, createdAt: 1 });
      for (let i = 0; i < remaining.length; i += 1) {
        if (remaining[i].order !== i) {
          remaining[i].order = i;
          await remaining[i].save(opts);
        }
      }
    }
  });

  await notifyItineraryChange({
    trip,
    actorId: userId,
    title: `Activity removed from ${trip.title}`,
    message: `"${deletedTitle}" was removed from the itinerary.`,
  });

  return { deletedActivityId: String(activityId) };
}

export async function reorderActivities({ tripId, dayId, userId, orderedActivityIds }) {
  await loadTripWithAccess(tripId, userId, [
    TRIP_MEMBER_ROLES.OWNER,
    TRIP_MEMBER_ROLES.EDITOR,
  ]);

  const day = await ItineraryDay.findOne({ _id: dayId, tripId });
  if (!day) {
    throw new AppError(404, 'ITINERARY_DAY_NOT_FOUND', 'Itinerary day not found for this trip');
  }

  const dayActivities = await ItineraryActivity.find({ tripId, dayId });
  const existingIds = new Set(dayActivities.map((a) => String(a._id)));
  const uniqueRequested = Array.from(new Set(orderedActivityIds.map(String)));

  if (
    uniqueRequested.length !== dayActivities.length ||
    uniqueRequested.some((id) => !existingIds.has(id))
  ) {
    throw new AppError(
      400,
      'INVALID_ACTIVITY_ORDER',
      'Ordered activity list must include every activity belonging to this day.'
    );
  }

  await withOptionalTransaction(async (session) => {
    const opts = session ? { session } : {};
    for (let i = 0; i < uniqueRequested.length; i += 1) {
      await ItineraryActivity.updateOne(
        { _id: uniqueRequested[i], tripId, dayId },
        { $set: { order: i } },
        opts
      );
    }
  });

  const updated = await ItineraryActivity.find({ tripId, dayId }).sort({ order: 1 }).lean();
  return {
    dayId: String(dayId),
    activities: updated.map(serializeActivity),
  };
}

export async function moveActivity({ tripId, activityId, userId, targetDayId, targetOrder }) {
  const { trip } = await loadTripWithAccess(tripId, userId, [
    TRIP_MEMBER_ROLES.OWNER,
    TRIP_MEMBER_ROLES.EDITOR,
  ]);

  const [activity, targetDay] = await Promise.all([
    ItineraryActivity.findOne({ _id: activityId, tripId: trip._id }),
    ItineraryDay.findOne({ _id: targetDayId, tripId: trip._id }),
  ]);

  if (!activity) {
    throw new AppError(404, 'ACTIVITY_NOT_FOUND', 'Itinerary activity not found for this trip');
  }
  if (!targetDay) {
    throw new AppError(
      400,
      'INVALID_ITINERARY_DAY',
      'Target itinerary day does not belong to this trip.'
    );
  }

  const sourceDayId = activity.dayId ? String(activity.dayId) : null;
  const targetSiblings = await ItineraryActivity.find({
    tripId: trip._id,
    dayId: targetDay._id,
  })
    .sort({ order: 1 })
    .lean();

  const conflicts = detectTimeConflicts(activity, targetSiblings, activity._id);

  await withOptionalTransaction(async (session) => {
    const opts = session ? { session } : {};
    const filteredTarget = targetSiblings.filter((a) => String(a._id) !== String(activity._id));
    const insertAt =
      targetOrder !== undefined
        ? Math.min(Math.max(0, targetOrder), filteredTarget.length)
        : filteredTarget.length;

    activity.dayId = targetDay._id;
    activity.dayNumber = targetDay.dayNumber;
    activity.isUnscheduledOutOfRange = false;
    activity.order = insertAt;
    await activity.save(opts);

    filteredTarget.splice(insertAt, 0, activity);
    for (let i = 0; i < filteredTarget.length; i += 1) {
      await ItineraryActivity.updateOne(
        { _id: filteredTarget[i]._id },
        { $set: { order: i } },
        opts
      );
    }

    if (sourceDayId && sourceDayId !== String(targetDay._id)) {
      const sourceRemaining = await ItineraryActivity.find(
        { tripId: trip._id, dayId: sourceDayId },
        null,
        opts
      ).sort({ order: 1 });
      for (let i = 0; i < sourceRemaining.length; i += 1) {
        if (sourceRemaining[i].order !== i) {
          sourceRemaining[i].order = i;
          await sourceRemaining[i].save(opts);
        }
      }
    }
  });

  const warnings =
    conflicts.length > 0
      ? [
          `Time conflict detected on Day ${targetDay.dayNumber} with ${conflicts
            .map((c) => `"${c.title}" (${c.startTime})`)
            .join(', ')}.`,
        ]
      : [];

  return {
    activity: serializeActivity(activity),
    conflicts,
    warnings,
  };
}

export async function updateActivityStatus({ tripId, activityId, userId, status }) {
  const { trip } = await loadTripWithAccess(tripId, userId, [
    TRIP_MEMBER_ROLES.OWNER,
    TRIP_MEMBER_ROLES.EDITOR,
  ]);

  const activity = await ItineraryActivity.findOne({ _id: activityId, tripId: trip._id });
  if (!activity) {
    throw new AppError(404, 'ACTIVITY_NOT_FOUND', 'Itinerary activity not found for this trip');
  }

  activity.status = status;
  await activity.save();

  const allActivities = await ItineraryActivity.find({ tripId: trip._id }).lean();
  const progress = computeItineraryProgress(allActivities);

  return {
    activity: serializeActivity(activity),
    progress,
  };
}

export async function duplicateActivity({ tripId, activityId, userId }) {
  const { trip } = await loadTripWithAccess(tripId, userId, [
    TRIP_MEMBER_ROLES.OWNER,
    TRIP_MEMBER_ROLES.EDITOR,
  ]);

  const source = await ItineraryActivity.findOne({ _id: activityId, tripId: trip._id }).lean();
  if (!source) {
    throw new AppError(404, 'ACTIVITY_NOT_FOUND', 'Itinerary activity not found for this trip');
  }

  const siblings = source.dayId
    ? await ItineraryActivity.find({ tripId: trip._id, dayId: source.dayId }).lean()
    : [];
  const maxOrder = siblings.reduce((max, a) => Math.max(max, a.order ?? 0), -1);

  const created = await ItineraryActivity.create({
    tripId: trip._id,
    dayId: source.dayId,
    dayNumber: source.dayNumber,
    isUnscheduledOutOfRange: Boolean(source.isUnscheduledOutOfRange),
    title: `${source.title} (Copy)`.slice(0, 160),
    description: source.description || '',
    activityType: source.activityType || 'CUSTOM',
    startTime: source.startTime || null,
    endTime: source.endTime || null,
    durationMinutes: source.durationMinutes ?? null,
    locationName: source.locationName || '',
    coordinates: source.coordinates || { lat: null, lng: null },
    destinationId: source.destinationId || null,
    listingId: source.listingId || null,
    sourceSnapshot: source.sourceSnapshot || { sourceType: 'CUSTOM' },
    customLocation: source.customLocation || { address: '', city: '', country: '' },
    estimatedCost: source.estimatedCost ?? 0,
    currency: source.currency || trip.budget?.currency || 'USD',
    notes: source.notes || '',
    bookingReference: source.bookingReference || '',
    status: 'PENDING',
    priority: source.priority || 'MEDIUM',
    coverImageUrl: source.coverImageUrl || '',
    order: maxOrder + 1,
    createdBy: userId,
  });

  const conflicts = source.dayId ? detectTimeConflicts(created, siblings, created._id) : [];
  const warnings =
    conflicts.length > 0
      ? [
          `Time conflict detected with ${conflicts.map((c) => `"${c.title}" (${c.startTime})`).join(', ')}.`,
        ]
      : [];

  return {
    activity: serializeActivity(created),
    conflicts,
    warnings,
  };
}

export async function validateItinerary({ tripId, userId }) {
  const { trip } = await loadTripWithAccess(
    tripId,
    userId,
    [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER],
    { allowArchivedMutation: true }
  );

  const [days, activities] = await Promise.all([
    ItineraryDay.find({ tripId: trip._id }).sort({ dayNumber: 1 }).lean(),
    ItineraryActivity.find({ tripId: trip._id }).sort({ dayNumber: 1, order: 1 }).lean(),
  ]);

  const validation = validateTripItinerary({ trip, days, activities });
  const progress = computeItineraryProgress(activities);

  return {
    tripId: String(trip._id),
    progress,
    validation,
  };
}
