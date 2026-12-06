import jwt from 'jsonwebtoken';
import { getEnv } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { User, USER_STATUSES, SELLER_APPLICATION_STATUSES, USER_ROLES } from '../modules/users/user.model.js';

/**
 * Verifies short-lived JWT access token and hydrates authoritative user state from MongoDB.
 * Never trusts role claims supplied by the client without confirming active account status.
 */
export const authenticate = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication token is required');
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication token is required');
  }

  const env = getEnv();
  let decoded;
  try {
    decoded = jwt.verify(token, env.jwt.accessSecret, {
      issuer: env.jwt.issuer,
      audience: env.jwt.audience,
    });
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw new AppError(401, 'TOKEN_EXPIRED', 'Access token has expired');
    }
    throw new AppError(401, 'INVALID_TOKEN', 'Invalid authentication token');
  }

  const user = await User.findById(decoded.sub);
  if (!user) {
    throw new AppError(401, 'INVALID_TOKEN', 'User session is no longer valid');
  }

  if (user.status === USER_STATUSES.SUSPENDED) {
    throw new AppError(403, 'ACCOUNT_SUSPENDED', 'This account has been suspended');
  }

  if (user.status === USER_STATUSES.DISABLED) {
    throw new AppError(403, 'ACCOUNT_DISABLED', 'This account is disabled');
  }

  if (!user.emailVerified) {
    throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Email address must be verified');
  }

  if (user.passwordChangedAt && decoded.iat) {
    const changedAtSeconds = Math.floor(user.passwordChangedAt.getTime() / 1000);
    if (decoded.iat < changedAtSeconds) {
      throw new AppError(
        401,
        'TOKEN_REVOKED',
        'Session invalidated due to recent password change'
      );
    }
  }

  req.user = {
    id: String(user._id),
    name: user.name,
    email: user.email,
    normalizedEmail: user.normalizedEmail,
    role: user.role,
    status: user.status,
    emailVerified: user.emailVerified,
    sellerApplicationStatus: user.sellerApplicationStatus,
    preferences: user.preferences,
  };
  req.auth = {
    jti: decoded.jti,
    iat: decoded.iat,
    exp: decoded.exp,
  };

  next();
});

/**
 * Enforces server-side RBAC on protected endpoints.
 */
export function authorizeRoles(...allowedRoles) {
  return function roleAuthorizationMiddleware(req, _res, next) {
    if (!req.user) {
      return next(
        new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required')
      );
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(
          403,
          'FORBIDDEN',
          'You do not have permission to access this resource'
        )
      );
    }

    return next();
  };
}

/**
 * Reusable guard for Phase 3 seller endpoints requiring completed admin verification.
 */
export function requireVerifiedSeller(req, _res, next) {
  if (!req.user) {
    return next(
      new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required')
    );
  }
  if (req.user.role !== USER_ROLES.SELLER) {
    return next(new AppError(403, 'FORBIDDEN', 'Seller role is required'));
  }
  if (req.user.sellerApplicationStatus !== SELLER_APPLICATION_STATUSES.VERIFIED) {
    return next(
      new AppError(
        403,
        'SELLER_NOT_VERIFIED',
        'Seller account verification must be approved before performing this action'
      )
    );
  }
  return next();
}

/**
 * Reusable resource ownership foundation for Phase 2+ modules (trips, listings, budgets).
 * @param {(req: import('express').Request) => Promise<string|null>|string|null} resolveOwnerId
 * @param {{ allowAdmin?: boolean }} [options]
 */
export function requireOwnership(resolveOwnerId, options = { allowAdmin: true }) {
  return asyncHandler(async (req, _res, next) => {
    if (!req.user) {
      throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required');
    }

    if (options.allowAdmin && req.user.role === USER_ROLES.ADMIN) {
      return next();
    }

    const ownerId = await resolveOwnerId(req);
    if (!ownerId) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Requested resource was not found');
    }

    if (String(ownerId) !== String(req.user.id)) {
      throw new AppError(
        403,
        'RESOURCE_FORBIDDEN',
        'You do not have permission to access this resource'
      );
    }

    return next();
  });
}

/**
 * Optional authentication: populates req.user when a valid Bearer token is present,
 * otherwise proceeds anonymously without throwing 401.
 */
export const optionalAuthenticate = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    req.user = null;
    return next();
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    req.user = null;
    return next();
  }
  try {
    const env = getEnv();
    const decoded = jwt.verify(token, env.jwt.accessSecret, {
      issuer: env.jwt.issuer,
      audience: env.jwt.audience,
    });
    const user = await User.findById(decoded.sub);
    if (user && user.status === USER_STATUSES.ACTIVE && user.emailVerified) {
      req.user = { id: String(user._id), role: user.role, email: user.email };
    } else {
      req.user = null;
    }
  } catch {
    req.user = null;
  }
  return next();
});
