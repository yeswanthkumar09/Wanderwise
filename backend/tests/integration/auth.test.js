import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { getEnv } from '../../src/config/env.js';
import { EmailVerificationChallenge } from '../../src/modules/auth/verificationChallenge.model.js';
import { PasswordResetToken } from '../../src/modules/auth/passwordResetToken.model.js';
import { RefreshSession } from '../../src/modules/auth/refreshSession.model.js';
import { USER_STATUSES, User } from '../../src/modules/users/user.model.js';
import { getMockEmailOutbox } from '../../src/services/email.service.js';
import {
  clearTestDatabase,
  extractCookies,
  startTestDatabase,
  stopTestDatabase,
} from '../helpers/testDb.js';

describe('Authentication, Verification, Sessions & Recovery Integration', () => {
  let app;

  beforeAll(async () => {
    await startTestDatabase();
    app = createApp({
      rateLimiters: {
        loginMax: 100,
        registerMax: 100,
        verificationMax: 100,
        recoveryMax: 100,
      },
    });
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  async function registerAndVerifyCustomer(overrides = {}) {
    const payload = {
      name: overrides.name || 'Maya Lin',
      email: overrides.email || 'maya@example.com',
      password: overrides.password || 'WanderWise123',
    };

    const regRes = await request(app).post('/api/v1/auth/register').send(payload);
    expect(regRes.status).toBe(201);

    const outbox = getMockEmailOutbox();
    const verificationMail = [...outbox]
      .reverse()
      .find((m) => m.meta?.type === 'email_verification');
    const code = verificationMail.meta.code;

    const verifyRes = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email: payload.email, code });
    expect(verifyRes.status).toBe(200);

    return { ...payload, code, user: verifyRes.body.data.user };
  }

  describe('Registration', () => {
    it('registers a valid customer with Argon2id hash, normalized email, and default CUSTOMER role', async () => {
      const res = await request(app).post('/api/v1/auth/register').send({
        name: '  Maya Lin  ',
        email: '  Maya.Lin@Example.COM ',
        password: 'WanderWise123',
      });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.role).toBe('CUSTOMER');
      expect(res.body.data.user.emailVerified).toBe(false);
      expect(res.body.data.user.passwordHash).toBeUndefined();

      const dbUser = await User.findOne({ normalizedEmail: 'maya.lin@example.com' }).select(
        '+passwordHash'
      );
      expect(dbUser).toBeTruthy();
      expect(dbUser.passwordHash).toMatch(/^\$argon2id\$/);
    });

    it('rejects duplicate email addresses regardless of casing', async () => {
      await request(app).post('/api/v1/auth/register').send({
        name: 'Maya Lin',
        email: 'maya@example.com',
        password: 'WanderWise123',
      });

      const dupRes = await request(app).post('/api/v1/auth/register').send({
        name: 'Maya Two',
        email: 'MAYA@EXAMPLE.COM',
        password: 'WanderWise123',
      });

      expect(dupRes.status).toBe(409);
      expect(dupRes.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
    });

    it('rejects invalid email, weak password, missing fields, and attempted ADMIN role injection', async () => {
      const invalidEmail = await request(app).post('/api/v1/auth/register').send({
        name: 'Maya',
        email: 'not-an-email',
        password: 'WanderWise123',
      });
      expect(invalidEmail.status).toBe(400);

      const weakPassword = await request(app).post('/api/v1/auth/register').send({
        name: 'Maya',
        email: 'maya@example.com',
        password: 'weak',
      });
      expect(weakPassword.status).toBe(400);

      const missingFields = await request(app).post('/api/v1/auth/register').send({
        email: 'maya@example.com',
      });
      expect(missingFields.status).toBe(400);

      const adminInjection = await request(app).post('/api/v1/auth/register').send({
        name: 'Attacker',
        email: 'attacker@example.com',
        password: 'WanderWise123',
        role: 'ADMIN',
      });
      expect(adminInjection.status).toBe(400);
      expect(await User.findOne({ normalizedEmail: 'attacker@example.com' })).toBeNull();
    });

    it('creates seller registration in PENDING_VERIFICATION without verified seller permissions', async () => {
      const res = await request(app).post('/api/v1/auth/register-seller').send({
        name: 'Alpine Guides',
        email: 'guides@example.com',
        password: 'WanderWise123',
      });

      expect(res.status).toBe(201);
      expect(res.body.data.user.role).toBe('SELLER');
      expect(res.body.data.user.sellerApplicationStatus).toBe('PENDING_VERIFICATION');
    });
  });

  describe('Email Verification & Resend', () => {
    it('verifies a valid code, rejects reused code, and sends welcome email', async () => {
      await request(app).post('/api/v1/auth/register').send({
        name: 'Liam',
        email: 'liam@example.com',
        password: 'WanderWise123',
      });

      const outbox = getMockEmailOutbox();
      const code = outbox[0].meta.code;

      const invalidRes = await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ email: 'liam@example.com', code: '000000' });
      expect(invalidRes.status).toBe(400);
      expect(invalidRes.body.error.code).toBe('INVALID_VERIFICATION_CODE');

      const validRes = await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ email: 'liam@example.com', code });
      expect(validRes.status).toBe(200);
      expect(validRes.body.data.user.emailVerified).toBe(true);

      const welcomeMail = getMockEmailOutbox().find((m) => m.meta?.type === 'welcome');
      expect(welcomeMail).toBeDefined();

      const reuseRes = await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ email: 'liam@example.com', code });
      expect(reuseRes.status).toBe(400);
      expect(reuseRes.body.error.code).toBe('EMAIL_ALREADY_VERIFIED');
    });

    it('rejects expired verification challenges and invalidates prior codes on resend', async () => {
      await request(app).post('/api/v1/auth/register').send({
        name: 'Nora',
        email: 'nora@example.com',
        password: 'WanderWise123',
      });

      const firstCode = getMockEmailOutbox()[0].meta.code;
      const user = await User.findOne({ normalizedEmail: 'nora@example.com' });

      // Force expiration on first challenge
      await EmailVerificationChallenge.updateMany(
        { userId: user._id },
        { $set: { expiresAt: new Date(Date.now() - 60_000) } }
      );

      const expiredRes = await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ email: 'nora@example.com', code: firstCode });
      expect(expiredRes.status).toBe(400);
      expect(expiredRes.body.error.code).toBe('VERIFICATION_CODE_EXPIRED');

      // Resend issues a fresh code and invalidates old challenges
      const resendRes = await request(app)
        .post('/api/v1/auth/resend-verification')
        .send({ email: 'nora@example.com' });
      expect(resendRes.status).toBe(200);

      const secondCode = getMockEmailOutbox().at(-1).meta.code;
      expect(secondCode).not.toBe(firstCode);

      const okRes = await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ email: 'nora@example.com', code: secondCode });
      expect(okRes.status).toBe(200);
    });

    it('enforces rate limiting on resend-verification', async () => {
      const rateLimitedApp = createApp({
        rateLimiters: { verificationMax: 2 },
      });

      await request(rateLimitedApp)
        .post('/api/v1/auth/resend-verification')
        .send({ email: 'nobody@example.com' });
      await request(rateLimitedApp)
        .post('/api/v1/auth/resend-verification')
        .send({ email: 'nobody@example.com' });
      const third = await request(rateLimitedApp)
        .post('/api/v1/auth/resend-verification')
        .send({ email: 'nobody@example.com' });

      expect(third.status).toBe(429);
      expect(third.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    });
  });

  describe('Login & Session Lifecycle (Refresh Rotation, Reuse Detection, CSRF & Logout)', () => {
    it('rejects unverified, suspended, missing-field, and wrong-credential logins cleanly', async () => {
      await request(app).post('/api/v1/auth/register').send({
        name: 'Sam',
        email: 'sam@example.com',
        password: 'WanderWise123',
      });

      const unverified = await request(app).post('/api/v1/auth/login').send({
        email: 'sam@example.com',
        password: 'WanderWise123',
      });
      expect(unverified.status).toBe(403);
      expect(unverified.body.error.code).toBe('EMAIL_NOT_VERIFIED');

      const missing = await request(app).post('/api/v1/auth/login').send({
        email: 'sam@example.com',
      });
      expect(missing.status).toBe(400);

      const wrongPass = await request(app).post('/api/v1/auth/login').send({
        email: 'sam@example.com',
        password: 'WrongPassword1',
      });
      const unknownEmail = await request(app).post('/api/v1/auth/login').send({
        email: 'unknown@example.com',
        password: 'WrongPassword1',
      });
      expect(wrongPass.status).toBe(401);
      expect(unknownEmail.status).toBe(401);
      expect(wrongPass.body.error.message).toBe(unknownEmail.body.error.message);

      // Verify then suspend
      const code = getMockEmailOutbox()[0].meta.code;
      await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ email: 'sam@example.com', code });
      await User.updateOne(
        { normalizedEmail: 'sam@example.com' },
        { $set: { status: USER_STATUSES.SUSPENDED } }
      );

      const suspended = await request(app).post('/api/v1/auth/login').send({
        email: 'sam@example.com',
        password: 'WanderWise123',
      });
      expect(suspended.status).toBe(403);
      expect(suspended.body.error.code).toBe('ACCOUNT_SUSPENDED');
    });

    it('issues HttpOnly refresh cookie, validates access token, rejects expired access token, and enforces CSRF', async () => {
      const account = await registerAndVerifyCustomer();

      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .set('Origin', 'http://localhost:5173')
        .send({ email: account.email, password: account.password });

      expect(loginRes.status).toBe(200);
      expect(loginRes.body.data.accessToken).toBeTruthy();
      expect(loginRes.body.data.user.passwordHash).toBeUndefined();

      const { raw, map } = extractCookies(loginRes);
      const refreshCookieHeader = raw.find((c) => c.startsWith('ww_refresh_token='));
      expect(refreshCookieHeader).toContain('HttpOnly');
      expect(map.ww_refresh_token).toBeTruthy();
      expect(map.ww_csrf_token).toBeTruthy();

      // Stored refresh session must never contain raw token
      const sessions = await RefreshSession.find({});
      expect(sessions).toHaveLength(1);
      expect(sessions[0].tokenHash).not.toBe(map.ww_refresh_token);

      // Valid access token works on /auth/me
      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${loginRes.body.data.accessToken}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body.data.user.email).toBe(account.email);

      // Expired access token is rejected
      const env = getEnv();
      const expiredJwt = jwt.sign(
        { sub: account.user.id, role: 'CUSTOMER', jti: 'expired_jti' },
        env.jwt.accessSecret,
        { expiresIn: -10, issuer: env.jwt.issuer, audience: env.jwt.audience }
      );
      const expiredMe = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${expiredJwt}`);
      expect(expiredMe.status).toBe(401);
      expect(expiredMe.body.error.code).toBe('TOKEN_EXPIRED');

      // CSRF protection rejects refresh without X-CSRF-Token header
      const missingCsrfRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', [
          `ww_refresh_token=${map.ww_refresh_token}`,
          `ww_csrf_token=${map.ww_csrf_token}`,
        ]);
      expect(missingCsrfRes.status).toBe(403);
      expect(missingCsrfRes.body.error.code).toBe('CSRF_VALIDATION_FAILED');
    });

    it('rotates refresh tokens, detects token reuse to revoke entire family, and invalidates on logout', async () => {
      const account = await registerAndVerifyCustomer();

      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: account.email, password: account.password });
      const initialCookies = extractCookies(loginRes).map;

      // 1. Valid refresh rotates token
      const refreshRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('X-CSRF-Token', initialCookies.ww_csrf_token)
        .set('Cookie', [
          `ww_refresh_token=${initialCookies.ww_refresh_token}`,
          `ww_csrf_token=${initialCookies.ww_csrf_token}`,
        ]);

      expect(refreshRes.status).toBe(200);
      expect(refreshRes.body.data.accessToken).toBeTruthy();
      const rotatedCookies = extractCookies(refreshRes).map;
      expect(rotatedCookies.ww_refresh_token).not.toBe(initialCookies.ww_refresh_token);

      // 2. Reuse of the old initial refresh token must revoke the ENTIRE token family
      const reuseRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('X-CSRF-Token', initialCookies.ww_csrf_token)
        .set('Cookie', [
          `ww_refresh_token=${initialCookies.ww_refresh_token}`,
          `ww_csrf_token=${initialCookies.ww_csrf_token}`,
        ]);

      expect(reuseRes.status).toBe(401);
      expect(reuseRes.body.error.code).toBe('TOKEN_REUSE_DETECTED');

      // Now even the rotated token is revoked because the family was compromised
      const compromisedFamilyRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('X-CSRF-Token', rotatedCookies.ww_csrf_token)
        .set('Cookie', [
          `ww_refresh_token=${rotatedCookies.ww_refresh_token}`,
          `ww_csrf_token=${rotatedCookies.ww_csrf_token}`,
        ]);
      expect(compromisedFamilyRes.status).toBe(401);

      // 3. New login + Logout revokes session cleanly
      const login2 = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: account.email, password: account.password });
      const cookies2 = extractCookies(login2).map;

      const logoutRes = await request(app)
        .post('/api/v1/auth/logout')
        .set('Origin', 'http://localhost:5173')
        .set('X-CSRF-Token', cookies2.ww_csrf_token)
        .set('Cookie', [
          `ww_refresh_token=${cookies2.ww_refresh_token}`,
          `ww_csrf_token=${cookies2.ww_csrf_token}`,
        ]);
      expect(logoutRes.status).toBe(200);

      const postLogoutRefresh = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('X-CSRF-Token', cookies2.ww_csrf_token)
        .set('Cookie', [
          `ww_refresh_token=${cookies2.ww_refresh_token}`,
          `ww_csrf_token=${cookies2.ww_csrf_token}`,
        ]);
      expect(postLogoutRefresh.status).toBe(401);

      const forgedRefresh = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('X-CSRF-Token', 'csrf123')
        .set('Cookie', ['ww_refresh_token=forged_token', 'ww_csrf_token=csrf123']);
      expect(forgedRefresh.status).toBe(401);
      expect(forgedRefresh.body.error.code).toBe('INVALID_REFRESH_TOKEN');
    });
  });

  describe('Password Recovery & Password Change', () => {
    it('prevents email enumeration on forgot-password and enforces single-use + expiry + session revocation on reset', async () => {
      const unknownRes = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'doesnotexist@example.com' });
      expect(unknownRes.status).toBe(200);

      const account = await registerAndVerifyCustomer();
      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: account.email, password: account.password });
      const sessionCookies = extractCookies(loginRes).map;

      const forgotRes = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: account.email });
      expect(forgotRes.status).toBe(200);
      expect(forgotRes.body.message).toBe(unknownRes.body.message);

      const resetMail = [...getMockEmailOutbox()]
        .reverse()
        .find((m) => m.meta?.type === 'password_reset');
      const rawToken = resetMail.meta.resetToken;

      const invalidTokenRes = await request(app)
        .post('/api/v1/auth/reset-password')
        .send({ token: 'invalid_token_value_123456', newPassword: 'NewPassword123' });
      expect(invalidTokenRes.status).toBe(400);
      expect(invalidTokenRes.body.error.code).toBe('INVALID_RESET_TOKEN');

      const validResetRes = await request(app)
        .post('/api/v1/auth/reset-password')
        .send({ token: rawToken, newPassword: 'NewPassword123' });
      expect(validResetRes.status).toBe(200);

      // Reused reset token must fail
      const reuseResetRes = await request(app)
        .post('/api/v1/auth/reset-password')
        .send({ token: rawToken, newPassword: 'AnotherPassword123' });
      expect(reuseResetRes.status).toBe(400);
      expect(reuseResetRes.body.error.code).toBe('RESET_TOKEN_USED');

      // Existing refresh session must be revoked after password reset
      const postResetRefresh = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('X-CSRF-Token', sessionCookies.ww_csrf_token)
        .set('Cookie', [
          `ww_refresh_token=${sessionCookies.ww_refresh_token}`,
          `ww_csrf_token=${sessionCookies.ww_csrf_token}`,
        ]);
      expect(postResetRefresh.status).toBe(401);

      // New password logs in cleanly
      const newLogin = await request(app).post('/api/v1/auth/login').send({
        email: account.email,
        password: 'NewPassword123',
      });
      expect(newLogin.status).toBe(200);
    });

    it('rejects expired reset tokens', async () => {
      const account = await registerAndVerifyCustomer();
      await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: account.email });
      const resetMail = [...getMockEmailOutbox()]
        .reverse()
        .find((m) => m.meta?.type === 'password_reset');

      await PasswordResetToken.updateMany(
        {},
        { $set: { expiresAt: new Date(Date.now() - 60_000) } }
      );

      const expiredRes = await request(app)
        .post('/api/v1/auth/reset-password')
        .send({ token: resetMail.meta.resetToken, newPassword: 'NewPassword123' });
      expect(expiredRes.status).toBe(400);
      expect(expiredRes.body.error.code).toBe('RESET_TOKEN_EXPIRED');
    });

    it('verifies current password on change-password and revokes active sessions', async () => {
      const account = await registerAndVerifyCustomer();
      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: account.email, password: account.password });
      const cookies = extractCookies(loginRes).map;

      const wrongCurrent = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${loginRes.body.data.accessToken}`)
        .send({ currentPassword: 'WrongPassword1', newPassword: 'ChangedPass123' });
      expect(wrongCurrent.status).toBe(401);

      const changeOk = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${loginRes.body.data.accessToken}`)
        .send({ currentPassword: account.password, newPassword: 'ChangedPass123' });
      expect(changeOk.status).toBe(200);

      const postChangeRefresh = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('X-CSRF-Token', cookies.ww_csrf_token)
        .set('Cookie', [
          `ww_refresh_token=${cookies.ww_refresh_token}`,
          `ww_csrf_token=${cookies.ww_csrf_token}`,
        ]);
      expect(postChangeRefresh.status).toBe(401);
    });
  });
});
