import { z } from 'zod';

const emailSchema = z
  .string({ required_error: 'Email is required' })
  .trim()
  .min(1, 'Email is required')
  .max(254, 'Email must not exceed 254 characters')
  .email('Please provide a valid email address');

const strongPasswordSchema = z
  .string({ required_error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password must not exceed 128 characters')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/[0-9]/, 'Password must include at least one number');

export const registerValidation = {
  body: z
    .object({
      name: z
        .string({ required_error: 'Name is required' })
        .trim()
        .min(2, 'Name must be at least 2 characters')
        .max(100, 'Name must not exceed 100 characters'),
      email: emailSchema,
      password: strongPasswordSchema,
    })
    .strict(),
};

export const verifyEmailValidation = {
  body: z
    .object({
      email: emailSchema,
      code: z
        .string({ required_error: 'Verification code is required' })
        .trim()
        .regex(/^\d{6}$/, 'Verification code must be a 6-digit numeric code'),
    })
    .strict(),
};

export const resendVerificationValidation = {
  body: z
    .object({
      email: emailSchema,
    })
    .strict(),
};

export const loginValidation = {
  body: z
    .object({
      email: emailSchema,
      password: z
        .string({ required_error: 'Password is required' })
        .min(1, 'Password is required')
        .max(128, 'Password must not exceed 128 characters'),
    })
    .strict(),
};

export const forgotPasswordValidation = {
  body: z
    .object({
      email: emailSchema,
    })
    .strict(),
};

export const resetPasswordValidation = {
  body: z
    .object({
      token: z
        .string({ required_error: 'Reset token is required' })
        .trim()
        .min(16, 'Reset token is invalid'),
      newPassword: strongPasswordSchema,
    })
    .strict(),
};

export const changePasswordValidation = {
  body: z
    .object({
      currentPassword: z
        .string({ required_error: 'Current password is required' })
        .min(1, 'Current password is required')
        .max(128),
      newPassword: strongPasswordSchema,
    })
    .strict(),
};
