import { apiRequest } from '@/services/apiClient';

export const TRIP_STATUSES = [
  'DRAFT',
  'PLANNING',
  'READY',
  'COMPLETED',
  'CANCELLED',
  'ARCHIVED',
];

export const TRIP_STATUS_LABELS = {
  DRAFT: 'Draft',
  PLANNING: 'Planning',
  READY: 'Ready',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  ARCHIVED: 'Archived',
};

export const TRIP_VISIBILITY_OPTIONS = [
  { value: 'PRIVATE', label: 'Private (Only me)' },
  { value: 'INVITE_ONLY', label: 'Invite Only (Collaborators)' },
];

export const SUPPORTED_CURRENCIES = [
  'USD',
  'EUR',
  'GBP',
  'JPY',
  'INR',
  'AUD',
  'CAD',
  'CHF',
  'SGD',
  'THB',
];

export const TRAVEL_PACES = [
  { value: 'RELAXED', label: 'Relaxed' },
  { value: 'BALANCED', label: 'Balanced' },
  { value: 'PACKED', label: 'Packed' },
];

export const ACTIVITY_TYPE_OPTIONS = [
  { value: 'DESTINATION', label: 'Destination' },
  { value: 'ATTRACTION', label: 'Attraction' },
  { value: 'ACCOMMODATION', label: 'Accommodation' },
  { value: 'RESTAURANT', label: 'Restaurant' },
  { value: 'GUIDED_TOUR', label: 'Guided Tour' },
  { value: 'TRANSPORTATION', label: 'Transportation' },
  { value: 'LOCAL_EXPERIENCE', label: 'Local Experience' },
  { value: 'CUSTOM', label: 'Custom Activity' },
];

export const ACTIVITY_STATUS_OPTIONS = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'SKIPPED', label: 'Skipped' },
];

export const ACTIVITY_PRIORITY_OPTIONS = [
  { value: 'LOW', label: 'Low' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HIGH', label: 'High' },
];

export const TRAVEL_STYLE_OPTIONS = [
  'Cultural',
  'Adventure',
  'Culinary',
  'Wellness',
  'Nature',
  'Family',
  'Budget-Friendly',
  'Luxury',
];

export const BUDGET_ALLOCATION_OPTIONS = [
  'Accommodation',
  'Food & Dining',
  'Tours & Activities',
  'Transportation',
  'Buffer / Miscellaneous',
];

function toQueryString(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      search.set(key, String(value).trim());
    }
  });
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export function fetchMyTrips(params = {}) {
  return apiRequest(`/trips${toQueryString(params)}`);
}

export function createTrip(payload) {
  return apiRequest('/trips', { method: 'POST', body: payload });
}

export function fetchTripDetails(tripId) {
  return apiRequest(`/trips/${tripId}`);
}

export function updateTrip(tripId, payload) {
  return apiRequest(`/trips/${tripId}`, { method: 'PATCH', body: payload });
}

export function archiveTrip(tripId) {
  return apiRequest(`/trips/${tripId}/archive`, { method: 'POST' });
}

export function restoreTrip(tripId) {
  return apiRequest(`/trips/${tripId}/restore`, { method: 'POST' });
}

export function deleteTrip(tripId) {
  return apiRequest(`/trips/${tripId}`, { method: 'DELETE' });
}

export function fetchTripBudget(tripId) {
  return apiRequest(`/trips/${tripId}/budget`);
}

export function updateTripBudget(tripId, payload) {
  return apiRequest(`/trips/${tripId}/budget`, { method: 'PATCH', body: payload });
}

export function fetchTripItinerary(tripId) {
  return apiRequest(`/trips/${tripId}/itinerary`);
}

export function generateItineraryDays(tripId) {
  return apiRequest(`/trips/${tripId}/itinerary/generate-days`, { method: 'POST' });
}

export function updateItineraryDay(tripId, dayId, payload) {
  return apiRequest(`/trips/${tripId}/itinerary/days/${dayId}`, {
    method: 'PATCH',
    body: payload,
  });
}

export function addItineraryActivity(tripId, payload) {
  return apiRequest(`/trips/${tripId}/itinerary/activities`, {
    method: 'POST',
    body: payload,
  });
}

export function updateItineraryActivity(tripId, activityId, payload) {
  return apiRequest(`/trips/${tripId}/itinerary/activities/${activityId}`, {
    method: 'PATCH',
    body: payload,
  });
}

export function deleteItineraryActivity(tripId, activityId) {
  return apiRequest(`/trips/${tripId}/itinerary/activities/${activityId}`, {
    method: 'DELETE',
  });
}

export function reorderItineraryActivities(tripId, dayId, orderedActivityIds) {
  return apiRequest(`/trips/${tripId}/itinerary/days/${dayId}/reorder`, {
    method: 'POST',
    body: { orderedActivityIds },
  });
}

export function moveItineraryActivity(tripId, activityId, targetDayId, targetOrder) {
  return apiRequest(`/trips/${tripId}/itinerary/activities/${activityId}/move`, {
    method: 'POST',
    body: { targetDayId, ...(targetOrder !== undefined ? { targetOrder } : {}) },
  });
}

export function fetchTripMembers(tripId) {
  return apiRequest(`/trips/${tripId}/members`);
}

export function inviteTripMember(tripId, payload) {
  return apiRequest(`/trips/${tripId}/invitations`, { method: 'POST', body: payload });
}

export function revokeTripInvitation(tripId, invitationId) {
  return apiRequest(`/trips/${tripId}/invitations/${invitationId}/revoke`, { method: 'POST' });
}

export function updateTripMemberRole(tripId, memberId, role) {
  return apiRequest(`/trips/${tripId}/members/${memberId}`, {
    method: 'PATCH',
    body: { role },
  });
}

export function removeTripMember(tripId, memberId) {
  return apiRequest(`/trips/${tripId}/members/${memberId}`, { method: 'DELETE' });
}

export function fetchMyTripInvitations() {
  return apiRequest('/trips/invitations/mine');
}

export function acceptTripInvitation(invitationId) {
  return apiRequest(`/trips/invitations/${invitationId}/accept`, { method: 'POST' });
}

export function rejectTripInvitation(invitationId) {
  return apiRequest(`/trips/invitations/${invitationId}/reject`, { method: 'POST' });
}

export function acceptTripInvitationByToken(token) {
  return apiRequest('/trips/invitations/accept-token', { method: 'POST', body: { token } });
}

export function fetchTripComments(tripId, params = {}) {
  return apiRequest(`/trips/${tripId}/comments${toQueryString(params)}`);
}

export function createTripComment(tripId, payload) {
  return apiRequest(`/trips/${tripId}/comments`, { method: 'POST', body: payload });
}

export function updateTripComment(tripId, commentId, body) {
  return apiRequest(`/trips/${tripId}/comments/${commentId}`, {
    method: 'PATCH',
    body: { body },
  });
}

export function deleteTripComment(tripId, commentId) {
  return apiRequest(`/trips/${tripId}/comments/${commentId}`, { method: 'DELETE' });
}

export function duplicateTrip(tripId) {
  return apiRequest(`/trips/${tripId}/duplicate`, { method: 'POST' });
}

export function updateItineraryActivityStatus(tripId, activityId, status) {
  return apiRequest(`/trips/${tripId}/itinerary/activities/${activityId}/status`, {
    method: 'PATCH',
    body: { status },
  });
}

export function duplicateItineraryActivity(tripId, activityId) {
  return apiRequest(`/trips/${tripId}/itinerary/activities/${activityId}/duplicate`, {
    method: 'POST',
  });
}

export function validateTripItinerary(tripId) {
  return apiRequest(`/trips/${tripId}/validate-itinerary`, { method: 'POST' });
}
