import { getMyTravelPreferences } from '../recommendations/recommendation.service.js';
import { getTripDetails } from '../trips/trip.service.js';
import { AIMessage } from './ai.message.model.js';

const MAX_HISTORY_MESSAGES = 8;

/**
 * Builds bounded, authorization-checked context for an AI turn.
 * Never loads unrelated users' trips, expenses, or unbounded message history.
 */
export async function buildTurnContext({ userId, conversation, requestedTripId = null }) {
  const preferences = await getMyTravelPreferences({ userId });

  const activeTripId = requestedTripId || conversation?.contextMetadata?.activeTripId || null;
  let tripSummary = null;
  if (activeTripId) {
    try {
      const tripData = await getTripDetails({ tripId: String(activeTripId), userId });
      const trip = tripData?.trip || tripData;
      if (trip) {
        tripSummary = {
          id: String(trip.id || trip._id),
          title: trip.title,
          status: trip.status,
          startDate: trip.startDate,
          endDate: trip.endDate,
          travelersCount: trip.travelersCount,
          budget: trip.budget || null,
          destinationsCount: (trip.destinations || []).length,
        };
      }
    } catch {
      // If user lost access or trip no longer exists, omit silently rather than leaking or crashing
      tripSummary = null;
    }
  }

  const recentMessages = await AIMessage.find({ conversationId: conversation._id })
    .sort({ createdAt: -1 })
    .limit(MAX_HISTORY_MESSAGES)
    .lean();

  recentMessages.reverse();

  return {
    preferences: {
      preferredCategories: preferences.preferredCategories || [],
      maxBudgetPerDay: preferences.maxBudgetPerDay ?? null,
      currency: preferences.currency || 'USD',
      preferredClimates: preferences.preferredClimates || [],
    },
    activeTrip: tripSummary,
    memorySummary: conversation.memorySummary || '',
    recentMessages: recentMessages.map((m) => ({
      role: m.role,
      content: String(m.content || '').slice(0, 2000),
    })),
  };
}
