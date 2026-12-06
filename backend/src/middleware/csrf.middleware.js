import { getEnv } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { timingSafeEqualHex } from '../utils/crypto.js';

export const REFRESH_COOKIE_NAME = 'ww_refresh_token';
export const CSRF_COOKIE_NAME = 'ww_csrf_token';

/**
 * Protects cookie-authenticated state-changing endpoints against CSRF
 * using allowed Origin verification and double-submit CSRF header validation.
 */
export function verifyCsrf(req, _res, next) {
  const env = getEnv();
  const origin = req.headers.origin;
  const referer = req.headers.referer;

  if (origin) {
    if (origin !== env.frontendUrl) {
      return next(
        new AppError(403, 'CSRF_ORIGIN_FORBIDDEN', 'Request origin is not permitted')
      );
    }
  } else if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (refOrigin !== env.frontendUrl) {
        return next(
          new AppError(403, 'CSRF_ORIGIN_FORBIDDEN', 'Request referer is not permitted')
        );
      }
    } catch {
      return next(
        new AppError(403, 'CSRF_ORIGIN_FORBIDDEN', 'Invalid request referer')
      );
    }
  }

  const refreshCookie = req.cookies?.[REFRESH_COOKIE_NAME];
  const csrfCookie = req.cookies?.[CSRF_COOKIE_NAME];
  const csrfHeader = req.headers['x-csrf-token'];

  // Enforce double-submit CSRF token whenever cookie-based auth is active
  if (refreshCookie || csrfCookie) {
    if (
      typeof csrfHeader !== 'string' ||
      typeof csrfCookie !== 'string' ||
      !csrfHeader ||
      !timingSafeEqualHex(csrfHeader, csrfCookie)
    ) {
      return next(
        new AppError(
          403,
          'CSRF_VALIDATION_FAILED',
          'Missing or invalid CSRF protection token'
        )
      );
    }
  }

  return next();
}
