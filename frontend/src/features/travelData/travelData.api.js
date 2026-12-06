import { apiRequest } from '@/services/apiClient';

function toQueryString(params = {}) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      sp.set(k, String(v));
    }
  });
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

// Public Travel Knowledge APIs
export function fetchTravelDataDestinations(params = {}) {
  return apiRequest(`/travel-data/destinations${toQueryString(params)}`);
}

export function fetchTravelDataBySlug(slug) {
  return apiRequest(`/travel-data/destinations/${encodeURIComponent(slug)}`);
}

export function fetchTravelDataActivities() {
  return apiRequest('/travel-data/activities');
}

export function fetchDestinationAttractions(destinationId, params = {}) {
  return apiRequest(
    `/travel-data/destinations/${destinationId}/attractions${toQueryString(params)}`
  );
}

export function fetchDestinationGuides(destinationId) {
  return apiRequest(`/travel-data/destinations/${destinationId}/guides`);
}

export function fetchDestinationBudgets(destinationId) {
  return apiRequest(`/travel-data/destinations/${destinationId}/budget`);
}

export function fetchDestinationSampleItineraries(destinationId) {
  return apiRequest(`/travel-data/destinations/${destinationId}/sample-itineraries`);
}

// Admin Travel Knowledge APIs
export function adminFetchDestinationsList(params = {}) {
  return apiRequest(`/admin/destinations${toQueryString(params)}`);
}

export function adminFetchActivities() {
  return apiRequest('/admin/travel-data/activities');
}

export function adminCreateActivity(payload) {
  return apiRequest('/admin/travel-data/activities', { method: 'POST', body: payload });
}

export function adminUpdateActivity(id, payload) {
  return apiRequest(`/admin/travel-data/activities/${id}`, { method: 'PATCH', body: payload });
}

export function adminListKnowledge(entityPrefix, params = {}) {
  return apiRequest(`/admin/travel-data/${entityPrefix}${toQueryString(params)}`);
}

export function adminCreateKnowledge(entityPrefix, payload) {
  return apiRequest(`/admin/travel-data/${entityPrefix}`, { method: 'POST', body: payload });
}

export function adminUpdateKnowledge(entityPrefix, id, payload) {
  return apiRequest(`/admin/travel-data/${entityPrefix}/${id}`, { method: 'PATCH', body: payload });
}

export function adminPublishKnowledge(entityPrefix, id) {
  return apiRequest(`/admin/travel-data/${entityPrefix}/${id}/publish`, { method: 'PATCH' });
}

export function adminRejectKnowledge(entityPrefix, id, reason) {
  return apiRequest(`/admin/travel-data/${entityPrefix}/${id}/reject`, {
    method: 'PATCH',
    body: { reason },
  });
}

export function adminArchiveKnowledge(entityPrefix, id) {
  return apiRequest(`/admin/travel-data/${entityPrefix}/${id}/archive`, { method: 'PATCH' });
}
