import { apiRequest } from '@/services/apiClient';

export const BUSINESS_TYPES = [
  { value: 'TOUR_OPERATOR', label: 'Tour Operator' },
  { value: 'ACCOMMODATION_HOST', label: 'Accommodation Host' },
  { value: 'LOCAL_GUIDE', label: 'Local Guide' },
  { value: 'TRANSPORT_PROVIDER', label: 'Transport Provider' },
  { value: 'TRAVEL_AGENCY', label: 'Travel Agency' },
  { value: 'EXPERIENCE_CREATOR', label: 'Experience Creator' },
  { value: 'OTHER', label: 'Other' },
];

export const VERIFICATION_DOC_TYPES = [
  { value: 'BUSINESS_REGISTRATION', label: 'Business Registration' },
  { value: 'TOURISM_LICENSE', label: 'Tourism License' },
  { value: 'TAX_CERTIFICATE', label: 'Tax Certificate' },
  { value: 'INSURANCE_PROOF', label: 'Insurance Proof' },
  { value: 'IDENTITY_AUTHORIZATION', label: 'Identity / Signatory Authorization' },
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

export async function fetchSellerProfile() {
  return apiRequest('/seller/profile');
}

export async function updateSellerProfile(payload) {
  return apiRequest('/seller/profile', { method: 'PUT', body: payload });
}

export async function uploadVerificationDocument(file, documentType, notes = '') {
  const formData = new FormData();
  formData.append('document', file);
  formData.append('documentType', documentType);
  if (notes) formData.append('notes', notes);
  return apiRequest('/seller/verification-documents', {
    method: 'POST',
    body: formData,
  });
}

export async function deleteVerificationDocument(id) {
  return apiRequest(`/seller/verification-documents/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function getVerificationDocumentAccess(id) {
  return apiRequest(`/seller/verification-documents/${encodeURIComponent(id)}/access`);
}

export async function fetchSellerVerificationStatus() {
  return apiRequest('/seller/verification-status');
}

export async function fetchSellerDashboard() {
  return apiRequest('/seller/dashboard');
}

export async function uploadSellerListingImage(file, altText = '') {
  const formData = new FormData();
  formData.append('image', file);
  if (altText) formData.append('altText', altText);
  return apiRequest('/seller/media/listings', {
    method: 'POST',
    body: formData,
  });
}

export async function fetchSellerListings(params = {}) {
  return apiRequest(`/seller/listings${toQueryString(params)}`);
}

export async function fetchSellerListingById(id) {
  return apiRequest(`/seller/listings/${encodeURIComponent(id)}`);
}

export async function createSellerListing(payload) {
  return apiRequest('/seller/listings', { method: 'POST', body: payload });
}

export async function updateSellerListing(id, payload) {
  return apiRequest(`/seller/listings/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
  });
}

export async function deleteSellerListing(id) {
  return apiRequest(`/seller/listings/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function submitSellerListing(id) {
  return apiRequest(`/seller/listings/${encodeURIComponent(id)}/submit`, {
    method: 'POST',
  });
}

export async function fetchSellerInquiries(params = {}) {
  return apiRequest(`/seller/inquiries${toQueryString(params)}`);
}

export async function respondToSellerInquiry(id, responseMessage) {
  return apiRequest(`/seller/inquiries/${encodeURIComponent(id)}/respond`, {
    method: 'POST',
    body: { responseMessage },
  });
}

export async function fetchSellerBookingRequests(params = {}) {
  return apiRequest(`/seller/booking-requests${toQueryString(params)}`);
}

export async function respondToSellerBookingRequest(
  id,
  { decision, responseMessage = '', rejectionReason = '' }
) {
  return apiRequest(`/seller/booking-requests/${encodeURIComponent(id)}/respond`, {
    method: 'POST',
    body: { decision, responseMessage, rejectionReason },
  });
}

export async function fetchSellerAnalytics() {
  return apiRequest('/seller/analytics');
}
