import { getEnv } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';
import { logger } from '../../utils/logger.js';

const SUPPORTED_MODES = new Set(['DRIVING', 'WALKING', 'CYCLING']);
const OSRM_PROFILE_MAP = {
  DRIVING: 'driving',
  WALKING: 'foot',
  CYCLING: 'bike',
};

const ROUTE_CACHE_TTL_MS = 15 * 60 * 1000;
const routeCache = new Map();
const matrixCache = new Map();

export function haversineDistanceKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const r = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function validateCoordinates(point, label = 'location') {
  const lat = Number(point?.lat);
  const lng = Number(point?.lng);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    throw new AppError(400, 'INVALID_COORDINATES', `Invalid coordinates for ${label}.`);
  }
  return { lat, lng };
}

export function validateTravelMode(mode = 'DRIVING') {
  const normalized = String(mode || 'DRIVING').toUpperCase();
  if (!SUPPORTED_MODES.has(normalized)) {
    throw new AppError(
      400,
      'UNSUPPORTED_TRAVEL_MODE',
      `Unsupported travel mode '${mode}'. Supported: DRIVING, WALKING, CYCLING.`
    );
  }
  return normalized;
}

function estimateSpeedKmH(mode) {
  if (mode === 'WALKING') return 4.8;
  if (mode === 'CYCLING') return 15;
  return 55;
}

export async function fetchRouteFromProvider({ points, mode = 'DRIVING', providerOverride = null }) {
  const travelMode = validateTravelMode(mode);
  const validated = points.map((p, idx) => validateCoordinates(p, `stop ${idx + 1}`));
  if (validated.length < 2) {
    throw new AppError(400, 'ROUTE_POINTS_REQUIRED', 'At least 2 stops are required for a route.');
  }

  const cacheKey = `${travelMode}:${validated.map((p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join(';')}`;
  const cached = routeCache.get(cacheKey);
  if (!providerOverride && cached && cached.expiresAt > Date.now()) {
    return { ...cached.data, cached: true };
  }

  const env = getEnv();
  const activeMode = providerOverride || env.routing?.mode || 'mock';

  if (activeMode === 'osrm') {
    const profile = OSRM_PROFILE_MAP[travelMode];
    const coordsStr = validated.map((p) => `${p.lng},${p.lat}`).join(';');
    const url = `${env.routing.osrmBaseUrl}/route/v1/${profile}/${coordsStr}?overview=full&geometries=geojson&steps=false`;

    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) {
        throw new Error(`OSRM HTTP ${res.status}`);
      }
      const json = await res.json();
      if (json.code !== 'Ok' || !json.routes?.[0]) {
        throw new Error(`OSRM status ${json.code || 'UNKNOWN'}`);
      }
      const route = json.routes[0];
      const result = {
        available: true,
        provider: 'osrm',
        attribution: 'Routing data © OpenStreetMap contributors / OSRM',
        travelMode,
        distanceKm: Number((route.distance / 1000).toFixed(2)),
        durationMinutes: Math.round(route.duration / 60),
        geometry: route.geometry || null,
        isStraightLineApproximation: false,
        retrievedAt: new Date().toISOString(),
        cached: false,
      };
      routeCache.set(cacheKey, { data: result, expiresAt: Date.now() + ROUTE_CACHE_TTL_MS });
      return result;
    } catch (error) {
      logger.warn({ errMessage: error.message }, 'OSRM routing provider failed');
      return {
        available: false,
        provider: 'osrm',
        attribution: 'Routing data © OpenStreetMap contributors / OSRM',
        travelMode,
        distanceKm: null,
        durationMinutes: null,
        geometry: null,
        isStraightLineApproximation: false,
        error: 'External routing provider unavailable or timed out.',
        retrievedAt: new Date().toISOString(),
        cached: false,
      };
    }
  }

  // Mock / Straight-line approximation adapter (explicitly labeled)
  let totalKm = 0;
  for (let i = 0; i < validated.length - 1; i += 1) {
    totalKm += haversineDistanceKm(
      validated[i].lat,
      validated[i].lng,
      validated[i + 1].lat,
      validated[i + 1].lng
    );
  }
  const speed = estimateSpeedKmH(travelMode);
  const result = {
    available: true,
    provider: 'mock_routing_adapter',
    attribution: 'Estimated straight-line Haversine approximation (Mock Routing Adapter)',
    travelMode,
    distanceKm: Number(totalKm.toFixed(2)),
    durationMinutes: Math.max(1, Math.round((totalKm / speed) * 60)),
    geometry: {
      type: 'LineString',
      coordinates: validated.map((p) => [p.lng, p.lat]),
    },
    isStraightLineApproximation: true,
    retrievedAt: new Date().toISOString(),
    cached: false,
  };
  routeCache.set(cacheKey, { data: result, expiresAt: Date.now() + ROUTE_CACHE_TTL_MS });
  return result;
}

export async function fetchRouteMatrixFromProvider({
  locations,
  mode = 'DRIVING',
  providerOverride = null,
}) {
  const travelMode = validateTravelMode(mode);
  const validated = locations.map((p, idx) => validateCoordinates(p, `location ${idx + 1}`));
  if (validated.length < 2) {
    throw new AppError(400, 'MATRIX_POINTS_REQUIRED', 'At least 2 locations are required.');
  }

  const cacheKey = `${travelMode}:${validated.map((p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join(';')}`;
  const cached = matrixCache.get(cacheKey);
  if (!providerOverride && cached && cached.expiresAt > Date.now()) {
    return { ...cached.data, cached: true };
  }

  const env = getEnv();
  const activeMode = providerOverride || env.routing?.mode || 'mock';

  if (activeMode === 'osrm') {
    const profile = OSRM_PROFILE_MAP[travelMode];
    const coordsStr = validated.map((p) => `${p.lng},${p.lat}`).join(';');
    const url = `${env.routing.osrmBaseUrl}/table/v1/${profile}/${coordsStr}?annotations=distance,duration`;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`OSRM table HTTP ${res.status}`);
      const json = await res.json();
      if (json.code !== 'Ok' || !Array.isArray(json.distances)) {
        throw new Error(`OSRM table status ${json.code || 'UNKNOWN'}`);
      }
      const distanceMatrixKm = json.distances.map((row) =>
        row.map((d) => (d === null ? null : Number((d / 1000).toFixed(2))))
      );
      const durationMatrixMinutes = (json.durations || []).map((row) =>
        row.map((sec) => (sec === null ? null : Math.round(sec / 60)))
      );
      const result = {
        available: true,
        provider: 'osrm',
        attribution: 'Routing data © OpenStreetMap contributors / OSRM',
        travelMode,
        distanceMatrixKm,
        durationMatrixMinutes,
        isStraightLineApproximation: false,
        retrievedAt: new Date().toISOString(),
        cached: false,
      };
      matrixCache.set(cacheKey, { data: result, expiresAt: Date.now() + ROUTE_CACHE_TTL_MS });
      return result;
    } catch (error) {
      logger.warn({ errMessage: error.message }, 'OSRM matrix provider failed');
      return {
        available: false,
        provider: 'osrm',
        travelMode,
        distanceMatrixKm: null,
        durationMatrixMinutes: null,
        error: 'External routing matrix provider unavailable.',
        retrievedAt: new Date().toISOString(),
        cached: false,
      };
    }
  }

  const speed = estimateSpeedKmH(travelMode);
  const n = validated.length;
  const distanceMatrixKm = Array.from({ length: n }, () => Array(n).fill(0));
  const durationMatrixMinutes = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      if (i !== j) {
        const km = haversineDistanceKm(
          validated[i].lat,
          validated[i].lng,
          validated[j].lat,
          validated[j].lng
        );
        distanceMatrixKm[i][j] = Number(km.toFixed(2));
        durationMatrixMinutes[i][j] = Math.max(1, Math.round((km / speed) * 60));
      }
    }
  }

  const result = {
    available: true,
    provider: 'mock_routing_adapter',
    attribution: 'Estimated straight-line Haversine approximation (Mock Routing Adapter)',
    travelMode,
    distanceMatrixKm,
    durationMatrixMinutes,
    isStraightLineApproximation: true,
    retrievedAt: new Date().toISOString(),
    cached: false,
  };
  matrixCache.set(cacheKey, { data: result, expiresAt: Date.now() + ROUTE_CACHE_TTL_MS });
  return result;
}
