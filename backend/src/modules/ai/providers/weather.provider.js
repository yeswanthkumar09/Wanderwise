import { getEnv } from '../../../config/env.js';

const WEATHER_CACHE_TTL_MS = 30 * 60 * 1000;
const weatherCache = new Map();

export function clearWeatherCache() {
  weatherCache.clear();
}

const WMO_WEATHER_LABELS = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  71: 'Slight snow',
  73: 'Moderate snow',
  75: 'Heavy snow',
  80: 'Slight rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  95: 'Thunderstorm',
};

/**
 * Retrieves weather forecast from Open-Meteo (no API key required) or mock adapter in test mode.
 * Never fabricates live data when the external service is unavailable.
 */
export async function getWeatherForecastFromProvider({
  latitude,
  longitude,
  locationName = '',
  days = 5,
}) {
  const env = getEnv();
  const clampedDays = Math.min(Math.max(Number(days) || 5, 1), 7);
  const lat = Number(latitude);
  const lng = Number(longitude);

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return {
      available: false,
      provider: env.weather.mode === 'mock' ? 'mock_weather_adapter' : 'open-meteo',
      freshness: 'UNAVAILABLE',
      retrievedAt: new Date().toISOString(),
      error: 'Valid latitude and longitude coordinates are required for weather lookup.',
    };
  }

  const cacheKey = `${env.weather.mode}:${lat.toFixed(2)},${lng.toFixed(2)}:${clampedDays}`;
  const cached = weatherCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      ...cached.value,
      freshness: 'CACHED',
    };
  }

  if (env.weather.mode === 'mock') {
    const today = new Date();
    const daily = Array.from({ length: clampedDays }, (_, idx) => {
      const d = new Date(today.getTime() + idx * 86400000);
      return {
        date: d.toISOString().slice(0, 10),
        tempMaxC: 22 + (idx % 3),
        tempMinC: 11 + (idx % 2),
        precipitationMm: idx === 2 ? 4.2 : 0.0,
        condition: idx === 2 ? 'Slight rain' : 'Partly cloudy',
      };
    });
    const result = {
      available: true,
      isSimulated: true,
      provider: 'mock_weather_adapter',
      freshness: 'ESTIMATED',
      retrievedAt: new Date().toISOString(),
      locationName: locationName || `${lat.toFixed(2)}, ${lng.toFixed(2)}`,
      coordinates: { latitude: lat, longitude: lng },
      current: {
        temperatureC: 19.5,
        windSpeedKmh: 12.0,
        precipitationMm: 0,
        condition: 'Partly cloudy',
      },
      forecastDays: clampedDays,
      daily,
    };
    weatherCache.set(cacheKey, { value: result, expiresAt: Date.now() + WEATHER_CACHE_TTL_MS });
    return result;
  }

  const url =
    `${env.weather.baseUrl}?latitude=${encodeURIComponent(lat)}` +
    `&longitude=${encodeURIComponent(lng)}` +
    `&current=temperature_2m,precipitation,weather_code,wind_speed_10m` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code` +
    `&timezone=auto&forecast_days=${clampedDays}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);

  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!response.ok) {
      return {
        available: false,
        provider: 'open-meteo',
        freshness: 'UNAVAILABLE',
        retrievedAt: new Date().toISOString(),
        error: `Open-Meteo returned HTTP ${response.status}`,
      };
    }
    const payload = await response.json();
    const times = payload?.daily?.time || [];
    const daily = times.map((date, idx) => {
      const code = payload?.daily?.weather_code?.[idx];
      return {
        date,
        tempMaxC: payload?.daily?.temperature_2m_max?.[idx] ?? null,
        tempMinC: payload?.daily?.temperature_2m_min?.[idx] ?? null,
        precipitationMm: payload?.daily?.precipitation_sum?.[idx] ?? null,
        condition: WMO_WEATHER_LABELS[code] || `Weather code ${code ?? 'unknown'}`,
      };
    });

    const currentCode = payload?.current?.weather_code;
    const result = {
      available: true,
      isSimulated: false,
      provider: 'open-meteo',
      freshness: 'LIVE',
      retrievedAt: new Date().toISOString(),
      locationName: locationName || `${lat.toFixed(2)}, ${lng.toFixed(2)}`,
      coordinates: { latitude: lat, longitude: lng },
      current: payload?.current
        ? {
            temperatureC: payload.current.temperature_2m ?? null,
            windSpeedKmh: payload.current.wind_speed_10m ?? null,
            precipitationMm: payload.current.precipitation ?? null,
            condition: WMO_WEATHER_LABELS[currentCode] || 'Observed conditions',
          }
        : null,
      forecastDays: daily.length,
      daily,
    };

    weatherCache.set(cacheKey, { value: result, expiresAt: Date.now() + WEATHER_CACHE_TTL_MS });
    return result;
  } catch (err) {
    return {
      available: false,
      provider: 'open-meteo',
      freshness: 'UNAVAILABLE',
      retrievedAt: new Date().toISOString(),
      error: err?.name === 'AbortError' ? 'Weather provider request timed out.' : 'Weather provider unreachable.',
    };
  } finally {
    clearTimeout(timer);
  }
}
