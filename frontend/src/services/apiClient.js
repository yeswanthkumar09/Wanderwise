const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function readCookie(name) {
  if (typeof document === 'undefined' || !document.cookie) return '';
  const cookies = document.cookie.split(';');
  for (const part of cookies) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${name}=`)) {
      return decodeURIComponent(trimmed.slice(name.length + 1));
    }
  }
  return '';
}

let tokenProvider = () => null;
let sessionUpdater = () => {};
let sessionClearer = () => {};
let activeRefreshPromise = null;

export function configureApiClientAuth({ getAccessToken, onSessionRefreshed, onSessionExpired }) {
  tokenProvider = getAccessToken;
  sessionUpdater = onSessionRefreshed;
  sessionClearer = onSessionExpired;
}

async function parseJsonSafe(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Single-flight refresh call: concurrent 401 failures share one in-flight /auth/refresh request.
 */
export async function refreshAccessTokenSingleFlight() {
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    const csrfToken = readCookie('ww_csrf_token');
    const headers = {
      'Content-Type': 'application/json',
      ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
    };

    const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers,
    });

    const payload = await parseJsonSafe(response);
    if (!response.ok || !payload?.success) {
      sessionClearer();
      throw new ApiError(
        response.status,
        payload?.error?.code || 'REFRESH_FAILED',
        payload?.error?.message || 'Session expired. Please sign in again.',
        payload?.error?.details || null
      );
    }

    sessionUpdater(payload.data);
    return payload.data.accessToken;
  })().finally(() => {
    activeRefreshPromise = null;
  });

  return activeRefreshPromise;
}

/**
 * Reusable API client with credentialed cookies, CSRF headers, and automatic single-flight refresh retry.
 */
export async function apiRequest(
  endpoint,
  { method = 'GET', body, headers = {}, skipAuth = false, retryOnAuthError = true } = {}
) {
  const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  const accessToken = skipAuth ? null : tokenProvider();
  const csrfToken = readCookie('ww_csrf_token');

  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

  const requestHeaders = {
    ...(body !== undefined && !isFormData ? { 'Content-Type': 'application/json' } : {}),
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
    ...headers,
  };

  const response = await fetch(url, {
    method,
    credentials: 'include',
    headers: requestHeaders,
    body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
  });

  const payload = await parseJsonSafe(response);

  const isAuthEndpoint =
    endpoint.startsWith('/auth/login') ||
    endpoint.startsWith('/auth/refresh') ||
    endpoint.startsWith('/auth/register') ||
    endpoint.startsWith('/auth/verify-email') ||
    endpoint.startsWith('/auth/forgot-password') ||
    endpoint.startsWith('/auth/reset-password');

  if (
    response.status === 401 &&
    retryOnAuthError &&
    !skipAuth &&
    !isAuthEndpoint &&
    (payload?.error?.code === 'TOKEN_EXPIRED' ||
      payload?.error?.code === 'AUTHENTICATION_REQUIRED')
  ) {
    const freshToken = await refreshAccessTokenSingleFlight();
    return apiRequest(endpoint, {
      method,
      body,
      headers: {
        ...headers,
        Authorization: `Bearer ${freshToken}`,
      },
      skipAuth,
      retryOnAuthError: false,
    });
  }

  if (!response.ok || payload?.success === false) {
    throw new ApiError(
      response.status,
      payload?.error?.code || 'REQUEST_FAILED',
      payload?.error?.message || `Request failed with status ${response.status}`,
      payload?.error?.details || null
    );
  }

  return payload;
}
