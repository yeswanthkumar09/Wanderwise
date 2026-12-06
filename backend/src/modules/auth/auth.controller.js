import { getEnv } from '../../config/env.js';
import { CSRF_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../../middleware/csrf.middleware.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { USER_ROLES } from '../users/user.model.js';
import { getUserProfileById } from '../users/user.service.js';
import * as authService from './auth.service.js';

function getRequestMetadata(req) {
  return {
    userAgent: req.get('user-agent') || '',
    ipAddress: req.ip || '',
  };
}

function setAuthCookies(res, { refreshToken, refreshExpiresAt, csrfToken }) {
  const env = getEnv();
  const baseCookieOptions = {
    secure: env.isProduction,
    sameSite: 'lax',
    domain: env.cookie.domain,
    expires: refreshExpiresAt,
  };

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    ...baseCookieOptions,
    httpOnly: true,
    path: '/api/v1/auth',
  });

  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    ...baseCookieOptions,
    httpOnly: false,
    path: '/',
  });
}

function clearAuthCookies(res) {
  const env = getEnv();
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'lax',
    domain: env.cookie.domain,
    path: '/api/v1/auth',
  });
  res.clearCookie(CSRF_COOKIE_NAME, {
    httpOnly: false,
    secure: env.isProduction,
    sameSite: 'lax',
    domain: env.cookie.domain,
    path: '/',
  });
}

export const registerCustomer = asyncHandler(async (req, res) => {
  const result = await authService.registerAccount({
    ...req.body,
    accountType: USER_ROLES.CUSTOMER,
  });

  res.status(201).json({
    success: true,
    message:
      'Registration successful. Please check your email for your 6-digit verification code.',
    data: result,
  });
});

export const registerSeller = asyncHandler(async (req, res) => {
  const result = await authService.registerAccount({
    ...req.body,
    accountType: USER_ROLES.SELLER,
  });

  res.status(201).json({
    success: true,
    message:
      'Seller registration submitted. Verify your email to continue; provider verification requires administrator approval.',
    data: result,
  });
});

export const verifyEmail = asyncHandler(async (req, res) => {
  const result = await authService.verifyEmailChallenge(req.body);
  res.status(200).json({
    success: true,
    message: 'Email address verified successfully.',
    data: result,
  });
});

export const resendVerification = asyncHandler(async (req, res) => {
  const result = await authService.resendVerificationChallenge(req.body);
  res.status(200).json({
    success: true,
    message: result.message,
  });
});

export const login = asyncHandler(async (req, res) => {
  const session = await authService.loginUser({
    ...req.body,
    metadata: getRequestMetadata(req),
  });

  setAuthCookies(res, {
    refreshToken: session.refreshToken,
    refreshExpiresAt: session.refreshExpiresAt,
    csrfToken: session.csrfToken,
  });

  res.status(200).json({
    success: true,
    message: 'Signed in successfully.',
    data: {
      accessToken: session.accessToken,
      user: session.user,
    },
  });
});

export const refresh = asyncHandler(async (req, res) => {
  try {
    const session = await authService.refreshUserSession({
      rawRefreshToken: req.cookies?.[REFRESH_COOKIE_NAME],
      metadata: getRequestMetadata(req),
    });

    setAuthCookies(res, {
      refreshToken: session.refreshToken,
      refreshExpiresAt: session.refreshExpiresAt,
      csrfToken: session.csrfToken,
    });

    res.status(200).json({
      success: true,
      message: 'Session refreshed successfully.',
      data: {
        accessToken: session.accessToken,
        user: session.user,
      },
    });
  } catch (error) {
    clearAuthCookies(res);
    throw error;
  }
});

export const logout = asyncHandler(async (req, res) => {
  await authService.logoutUserSession({
    rawRefreshToken: req.cookies?.[REFRESH_COOKIE_NAME],
  });
  clearAuthCookies(res);

  res.status(200).json({
    success: true,
    message: 'Signed out successfully.',
  });
});

export const getCurrentUser = asyncHandler(async (req, res) => {
  const user = await getUserProfileById(req.user.id);
  res.status(200).json({
    success: true,
    message: 'Authenticated user retrieved.',
    data: { user },
  });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const result = await authService.requestPasswordReset(req.body);
  res.status(200).json({
    success: true,
    message: result.message,
  });
});

export const resetPassword = asyncHandler(async (req, res) => {
  await authService.resetPasswordWithToken(req.body);
  clearAuthCookies(res);

  res.status(200).json({
    success: true,
    message: 'Password has been reset successfully. Please sign in with your new password.',
  });
});

export const changePassword = asyncHandler(async (req, res) => {
  await authService.changeUserPassword({
    userId: req.user.id,
    ...req.body,
  });
  clearAuthCookies(res);

  res.status(200).json({
    success: true,
    message: 'Password updated successfully. Please sign in again.',
  });
});
