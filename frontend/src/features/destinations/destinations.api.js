import { apiRequest } from '@/services/apiClient';

export const DESTINATION_TYPES = [
  { value: 'CITY', label: 'City' },
  { value: 'REGION', label: 'Region' },
  { value: 'ISLAND', label: 'Island' },
  { value: 'MOUNTAIN', label: 'Mountain' },
  { value: 'COASTAL', label: 'Coastal' },
  { value: 'CULTURAL_SITE', label: 'Cultural Site' },
  { value: 'NATURE_RESERVE', label: 'Nature Reserve' },
  { value: 'RURAL', label: 'Rural' },
];

export const DESTINATION_CATEGORIES = [
  'NATURE',
  'CULTURE',
  'HERITAGE',
  'ADVENTURE',
  'CULINARY',
  'WELLNESS',
  'COASTAL',
  'ALPINE',
  'WILDLIFE',
  'URBAN',
];

export const BEST_TIME_OPTIONS = [
  { value: 'SPRING', label: 'Spring' },
  { value: 'SUMMER', label: 'Summer' },
  { value: 'AUTUMN', label: 'Autumn' },
  { value: 'WINTER', label: 'Winter' },
];

export async function fetchPublicDestinations(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      search.set(key, String(value).trim());
    }
  });
  const qs = search.toString();
  return apiRequest(`/destinations${qs ? `?${qs}` : ''}`, { skipAuth: true });
}

export async function fetchDestinationBySlug(slug) {
  return apiRequest(`/destinations/${encodeURIComponent(slug)}`, { skipAuth: true });
}
