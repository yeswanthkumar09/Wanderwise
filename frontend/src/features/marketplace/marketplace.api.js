import { apiRequest } from '@/services/apiClient';

export const LISTING_CATEGORIES = [
  'ACCOMMODATION',
  'GUIDED_TOURS',
  'LOCAL_EXPERIENCES',
  'TRANSPORTATION_SERVICES',
  'TRAVEL_PACKAGES',
  'ADVENTURE_ACTIVITIES',
  'OTHER_TRAVEL_SERVICES',
];

export const CATEGORY_LABELS = {
  ACCOMMODATION: 'Accommodation',
  GUIDED_TOURS: 'Guided Tours',
  LOCAL_EXPERIENCES: 'Local Experiences',
  TRANSPORTATION_SERVICES: 'Transportation Services',
  TRAVEL_PACKAGES: 'Travel Packages',
  ADVENTURE_ACTIVITIES: 'Adventure Activities',
  OTHER_TRAVEL_SERVICES: 'Other Travel Services',
};

export const PRICING_UNITS = ['PER_PERSON', 'PER_GROUP', 'PER_NIGHT', 'PER_DAY', 'FLAT'];

export const PRICING_UNIT_LABELS = {
  PER_PERSON: 'per person',
  PER_GROUP: 'per group',
  PER_NIGHT: 'per night',
  PER_DAY: 'per day',
  FLAT: 'flat rate',
};

export const PRICING_TYPES = ['ESTIMATED', 'FIXED'];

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

export async function fetchMarketplaceListings(params = {}) {
  return apiRequest(`/marketplace/listings${toQueryString(params)}`);
}

export async function fetchMarketplaceListingBySlug(slug) {
  return apiRequest(`/marketplace/listings/${encodeURIComponent(slug)}`);
}

export async function fetchPublicSellerProfile(sellerId) {
  return apiRequest(`/marketplace/sellers/${encodeURIComponent(sellerId)}`);
}

export async function createListingInquiry(listingId, { subject, message }) {
  return apiRequest(`/marketplace/listings/${encodeURIComponent(listingId)}/inquiries`, {
    method: 'POST',
    body: { subject, message },
  });
}

export async function createListingBookingRequest(
  listingId,
  { requestedDate, requestedEndDate, departureScheduleId, requestedGroupSize, customerMessage = '' }
) {
  return apiRequest(`/marketplace/listings/${encodeURIComponent(listingId)}/booking-requests`, {
    method: 'POST',
    body: {
      ...(requestedDate ? { requestedDate } : {}),
      ...(requestedEndDate ? { requestedEndDate } : {}),
      ...(departureScheduleId ? { departureScheduleId } : {}),
      requestedGroupSize: Number(requestedGroupSize),
      customerMessage,
    },
  });
}

export async function fetchCustomerInquiries(params = {}) {
  return apiRequest(`/customer/inquiries${toQueryString(params)}`);
}

export async function closeCustomerInquiry(id) {
  return apiRequest(`/customer/inquiries/${encodeURIComponent(id)}/close`, {
    method: 'POST',
  });
}

export async function fetchCustomerBookingRequests(params = {}) {
  return apiRequest(`/customer/booking-requests${toQueryString(params)}`);
}

export async function cancelCustomerBookingRequest(id) {
  return apiRequest(`/customer/booking-requests/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
  });
}

export async function createTripFromAcceptedBooking(id) {
  return apiRequest(`/customer/booking-requests/${encodeURIComponent(id)}/create-trip`, {
    method: 'POST',
  });
}
