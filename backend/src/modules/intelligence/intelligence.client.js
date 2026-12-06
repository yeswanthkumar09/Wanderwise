import { getEnv } from '../../config/env.js';
import { logger } from '../../utils/logger.js';

/**
 * Authenticated internal client for the Python Intelligence Service.
 * Never exposes internal tokens to the frontend and never lets Python failures crash Express.
 */
export async function callPythonIntelligence(endpoint, payload, { timeoutMs = 3000 } = {}) {
  const env = getEnv();
  const baseUrl = env.intelligence?.url;
  const token = env.intelligence?.token;

  if (!baseUrl || !token) {
    return { ok: false, reason: 'INTELLIGENCE_NOT_CONFIGURED', data: null };
  }

  try {
    const res = await fetch(`${baseUrl}${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Service-Token': token,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      logger.warn(
        { endpoint, status: res.status },
        'Python intelligence service returned non-OK status; using deterministic fallback'
      );
      return { ok: false, reason: `HTTP_${res.status}`, data: null };
    }

    const body = await res.json();
    if (!body?.success || !body?.data || typeof body.data !== 'object') {
      logger.warn(
        { endpoint },
        'Python intelligence service returned invalid response schema; using fallback'
      );
      return { ok: false, reason: 'INVALID_RESPONSE_SCHEMA', data: null };
    }

    return { ok: true, reason: null, data: body.data };
  } catch (error) {
    logger.warn(
      { endpoint, errMessage: error.message },
      'Python intelligence service unavailable or timed out; using deterministic fallback'
    );
    return { ok: false, reason: error.name === 'TimeoutError' ? 'TIMEOUT' : 'UNAVAILABLE', data: null };
  }
}
