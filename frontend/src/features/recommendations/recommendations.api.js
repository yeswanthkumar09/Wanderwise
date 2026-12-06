import { apiRequest } from '@/services/apiClient';

export const TRAVEL_STYLE_OPTIONS = [
  'ADVENTURE',
  'RELAXATION',
  'CULTURAL',
  'HISTORICAL',
  'NATURE',
  'SPIRITUAL',
  'FOOD',
  'BEACH',
  'WILDLIFE',
  'URBAN_EXPLORATION',
];

function toQueryString(params = {}) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      sp.set(k, String(v).trim());
    }
  });
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export function fetchDestinationRecommendations(params = {}) {
  return apiRequest(`/recommendations/destinations${toQueryString(params)}`);
}

export function fetchSimilarDestinations(destinationId, params = {}) {
  return apiRequest(`/recommendations/similar/${destinationId}${toQueryString(params)}`);
}

export function fetchTripRecommendations(tripId, params = {}) {
  return apiRequest(`/trips/${tripId}/recommendations${toQueryString(params)}`);
}

export function submitRecommendationFeedback(payload) {
  return apiRequest('/recommendations/feedback', { method: 'POST', body: payload });
}

export function fetchMyTravelPreferences() {
  return apiRequest('/users/me/travel-preferences');
}

export function updateMyTravelPreferences(payload) {
  return apiRequest('/users/me/travel-preferences', { method: 'PUT', body: payload });
}
