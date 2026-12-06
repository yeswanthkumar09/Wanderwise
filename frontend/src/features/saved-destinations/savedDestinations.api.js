import { apiRequest } from '@/services/apiClient';

export async function fetchSavedDestinations({ page = 1, limit = 20 } = {}) {
  return apiRequest(`/destinations/saved?page=${page}&limit=${limit}`);
}

export async function checkSavedStatus(destinationId) {
  return apiRequest(`/destinations/${encodeURIComponent(destinationId)}/saved-status`);
}

export async function saveDestination(destinationId) {
  return apiRequest(`/destinations/${encodeURIComponent(destinationId)}/save`, {
    method: 'POST',
  });
}

export async function removeSavedDestination(destinationId) {
  return apiRequest(`/destinations/${encodeURIComponent(destinationId)}/save`, {
    method: 'DELETE',
  });
}
