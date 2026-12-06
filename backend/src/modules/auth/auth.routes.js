import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { verifyCsrf } from '../../middleware/csrf.middleware.js';
import { validateRequest } from '../../middleware/validate.middleware.js';
import * as authController from './auth.controller.js';
import {
  changePasswordValidation,
  forgotPasswordValidation,
  loginValidation,
  registerValidation,
  resendVerificationValidation,
  resetPasswordValidation,
  verifyEmailValidation,
} from './auth.validation.js';

export function createAuthRouter(rateLimiters) {
  const router = Router();

  router.post(
    '/register',
    rateLimiters.registerLimiter,
    validateRequest(registerValidation),
    authController.registerCustomer
  );

  router.post(
    '/register-seller',
    rateLimiters.registerLimiter,
    validateRequest(registerValidation),
    authController.registerSeller
  );

  router.post(
    '/verify-email',
    rateLimiters.verificationLimiter,
    validateRequest(verifyEmailValidation),
    authController.verifyEmail
  );

  router.post(
    '/resend-verification',
    rateLimiters.verificationLimiter,
    validateRequest(resendVerificationValidation),
    authController.resendVerification
  );

  router.post(
    '/login',
    rateLimiters.loginLimiter,
    validateRequest(loginValidation),
    authController.login
  );

  router.post('/refresh', verifyCsrf, authController.refresh);

  router.post('/logout', verifyCsrf, authController.logout);

  router.get('/me', authenticate, authController.getCurrentUser);

  router.post(
    '/forgot-password',
    rateLimiters.recoveryLimiter,
    validateRequest(forgotPasswordValidation),
    authController.forgotPassword
  );

  router.post(
    '/reset-password',
    rateLimiters.recoveryLimiter,
    validateRequest(resetPasswordValidation),
    authController.resetPassword
  );

  router.post(
    '/change-password',
    authenticate,
    validateRequest(changePasswordValidation),
    authController.changePassword
  );

  return router;
}
