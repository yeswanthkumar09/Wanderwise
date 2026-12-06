import { apiRequest } from '@/services/apiClient';

export const ROUTE_MODES = [
  { value: 'DRIVING', label: 'Driving' },
  { value: 'WALKING', label: 'Walking' },
  { value: 'CYCLING', label: 'Cycling' },
];

export function calculateRoute(payload) {
  return apiRequest('/routing/calculate', { method: 'POST', body: payload });
}

export function calculateRouteMatrix(payload) {
  return apiRequest('/routing/matrix', { method: 'POST', body: payload });
}

export function optimizeTripRoute(tripId, payload) {
  return apiRequest(`/trips/${tripId}/route/optimize`, { method: 'POST', body: payload });
}

export function optimizeTripItinerary(tripId, payload) {
  return apiRequest(`/trips/${tripId}/itinerary/optimize`, { method: 'POST', body: payload });
}

export function applyTripItineraryOptimization(tripId, payload) {
  return apiRequest(`/trips/${tripId}/itinerary/optimize/apply`, {
    method: 'POST',
    body: payload,
  });
}

export function fetchTripFeasibility(tripId) {
  return apiRequest(`/trips/${tripId}/feasibility`);
}
