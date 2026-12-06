import { apiRequest } from '@/services/apiClient';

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

export async function fetchAdminOverview() {
  return apiRequest('/admin/overview');
}

// Destinations
export async function fetchAdminDestinations(params = {}) {
  return apiRequest(`/admin/destinations${toQueryString(params)}`);
}

export async function fetchAdminDestinationById(id) {
  return apiRequest(`/admin/destinations/${encodeURIComponent(id)}`);
}

export async function createAdminDestination(payload) {
  return apiRequest('/admin/destinations', { method: 'POST', body: payload });
}

export async function updateAdminDestination(id, payload) {
  return apiRequest(`/admin/destinations/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
  });
}

export async function publishAdminDestination(id) {
  return apiRequest(`/admin/destinations/${encodeURIComponent(id)}/publish`, {
    method: 'PATCH',
  });
}

export async function rejectAdminDestination(id, reason) {
  return apiRequest(`/admin/destinations/${encodeURIComponent(id)}/reject`, {
    method: 'PATCH',
    body: { reason },
  });
}

export async function archiveAdminDestination(id) {
  return apiRequest(`/admin/destinations/${encodeURIComponent(id)}/archive`, {
    method: 'PATCH',
  });
}

export async function deleteAdminDestination(id) {
  return apiRequest(`/admin/destinations/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function uploadAdminDestinationImage(file, altText = '', metadata = {}) {
  const formData = new FormData();
  formData.append('image', file);
  if (altText) formData.append('altText', altText);
  if (metadata.caption) formData.append('caption', metadata.caption);
  if (metadata.sourceType) formData.append('sourceType', metadata.sourceType);
  if (metadata.sourceUrl) formData.append('sourceUrl', metadata.sourceUrl);
  if (metadata.attribution) formData.append('attribution', metadata.attribution);
  if (metadata.license) formData.append('license', metadata.license);
  if (metadata.destinationId) formData.append('destinationId', metadata.destinationId);
  if (metadata.attractionId) formData.append('attractionId', metadata.attractionId);
  return apiRequest('/admin/media/destinations', {
    method: 'POST',
    body: formData,
  });
}

export async function fetchAdminMediaAssets(params = {}) {
  return apiRequest(`/admin/media${toQueryString(params)}`);
}

export async function moderateAdminMediaAsset(id, payload) {
  return apiRequest(`/admin/media/${encodeURIComponent(id)}/moderate`, {
    method: 'PATCH',
    body: payload,
  });
}

export async function deleteAdminDestinationMedia(publicId) {
  return apiRequest('/admin/media/destinations', {
    method: 'DELETE',
    body: { publicId },
  });
}

// Sellers
export async function fetchSellerVerifications(params = {}) {
  return apiRequest(`/admin/sellers/verifications${toQueryString(params)}`);
}

export async function fetchAdminSellerVerificationById(id) {
  return apiRequest(`/admin/sellers/${encodeURIComponent(id)}`);
}

export async function fetchAdminSellerDocumentAccess(sellerId, docId) {
  return apiRequest(
    `/admin/sellers/${encodeURIComponent(sellerId)}/documents/${encodeURIComponent(docId)}`
  );
}

export async function approveSellerVerification(id) {
  return apiRequest(`/admin/sellers/${encodeURIComponent(id)}/approve`, {
    method: 'PATCH',
  });
}

export async function rejectSellerVerification(id, reason) {
  return apiRequest(`/admin/sellers/${encodeURIComponent(id)}/reject`, {
    method: 'PATCH',
    body: { reason },
  });
}

// Marketplace Listing Moderation
export async function fetchAdminListings(params = {}) {
  return apiRequest(`/admin/listings${toQueryString(params)}`);
}

export async function fetchAdminListingById(id) {
  return apiRequest(`/admin/listings/${encodeURIComponent(id)}`);
}

export async function approveAdminListing(id) {
  return apiRequest(`/admin/listings/${encodeURIComponent(id)}/approve`, {
    method: 'PATCH',
  });
}

export async function rejectAdminListing(id, reason) {
  return apiRequest(`/admin/listings/${encodeURIComponent(id)}/reject`, {
    method: 'PATCH',
    body: { reason },
  });
}

export async function suspendAdminListing(id, reason) {
  return apiRequest(`/admin/listings/${encodeURIComponent(id)}/suspend`, {
    method: 'PATCH',
    body: { reason },
  });
}

export async function reinstateAdminListing(id) {
  return apiRequest(`/admin/listings/${encodeURIComponent(id)}/reinstate`, {
    method: 'PATCH',
  });
}

export async function archiveAdminListing(id) {
  return apiRequest(`/admin/listings/${encodeURIComponent(id)}/archive`, {
    method: 'PATCH',
  });
}

// Users
export async function fetchAdminUsers(params = {}) {
  return apiRequest(`/admin/users${toQueryString(params)}`);
}

export async function updateAdminUserStatus(id, { status, reason = '' }) {
  return apiRequest(`/admin/users/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: { status, reason },
  });
}

// Audit Logs
export async function fetchAuditLogs(params = {}) {
  return apiRequest(`/admin/audit-logs${toQueryString(params)}`);
}
