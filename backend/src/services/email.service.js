import nodemailer from 'nodemailer';
import { getEnv } from '../config/env.js';
import { logger } from '../utils/logger.js';
import {
  buildMarketplaceNotificationEmail,
  buildPasswordResetEmail,
  buildSecurityAlertEmail,
  buildVerificationEmail,
  buildWelcomeEmail,
} from './email.templates.js';

const mockOutbox = [];

function createSmtpTransport(emailConfig) {
  return nodemailer.createTransport({
    host: emailConfig.host,
    port: emailConfig.port,
    secure: emailConfig.port === 465,
    auth:
      emailConfig.user && emailConfig.password
        ? { user: emailConfig.user, pass: emailConfig.password }
        : undefined,
  });
}

let customTransportOverride = null;

/**
 * Allows unit/integration tests to inject a custom transport or inspect the mock outbox.
 */
export function setEmailTransportForTesting(transport) {
  customTransportOverride = transport;
}

export function getMockEmailOutbox() {
  return [...mockOutbox];
}

export function clearMockEmailOutbox() {
  mockOutbox.length = 0;
}

/**
 * Sends an email without throwing on transient provider failure so critical auth state transitions
 * are never left partially blocked by an unreachable SMTP relay.
 */
async function sendMailSafely({ to, subject, text, html, meta = {} }) {
  const env = getEnv();
  const payload = {
    from: env.email.from,
    to,
    subject,
    text,
    html,
  };

  try {
    if (customTransportOverride) {
      await customTransportOverride.sendMail(payload);
      return { delivered: true, mode: 'custom' };
    }

    if (env.email.transportMode === 'mock' || env.isTest) {
      mockOutbox.push({
        to,
        subject,
        text,
        html,
        meta,
        sentAt: new Date().toISOString(),
      });
      logger.info({ to, subject, mode: 'mock' }, 'Email recorded in test/mock outbox');
      return { delivered: true, mode: 'mock' };
    }

    const transporter = createSmtpTransport(env.email);
    await transporter.sendMail(payload);
    logger.info({ to, subject, mode: 'smtp' }, 'Email sent via SMTP');
    return { delivered: true, mode: 'smtp' };
  } catch (error) {
    logger.error(
      { to, subject, errMessage: error.message },
      'Email provider failed; continuing gracefully'
    );
    return { delivered: false, error: error.message };
  }
}

export async function sendVerificationEmail({ to, name, code, expiresMinutes = 15 }) {
  const content = buildVerificationEmail({ name, code, expiresMinutes });
  return sendMailSafely({
    to,
    ...content,
    meta: { type: 'email_verification', code },
  });
}

export async function sendWelcomeEmail({ to, name, role }) {
  const env = getEnv();
  const content = buildWelcomeEmail({
    name,
    role,
    loginUrl: `${env.frontendUrl}/auth/login`,
  });
  return sendMailSafely({
    to,
    ...content,
    meta: { type: 'welcome' },
  });
}

export async function sendPasswordResetEmail({ to, name, resetToken, expiresMinutes = 15 }) {
  const env = getEnv();
  const resetUrl = `${env.frontendUrl}/auth/reset-password?token=${encodeURIComponent(resetToken)}`;
  const content = buildPasswordResetEmail({ name, resetUrl, expiresMinutes });
  return sendMailSafely({
    to,
    ...content,
    meta: { type: 'password_reset', resetToken },
  });
}

export async function sendSecurityNotificationEmail({ to, name, eventTitle, eventDetails }) {
  const content = buildSecurityAlertEmail({ name, eventTitle, eventDetails });
  return sendMailSafely({
    to,
    ...content,
    meta: { type: 'security_alert' },
  });
}

export async function sendMarketplaceEmail({
  to,
  name,
  subject,
  heading,
  message,
  linkRoute = '',
  actionLabel = 'View in Wanderwise',
  notificationType = 'marketplace_notification',
}) {
  const env = getEnv();
  const actionUrl = linkRoute ? `${env.frontendUrl}${linkRoute}` : '';
  const content = buildMarketplaceNotificationEmail({
    name,
    subject,
    heading,
    message,
    actionUrl,
    actionLabel,
  });
  return sendMailSafely({
    to,
    ...content,
    meta: { type: notificationType },
  });
}
