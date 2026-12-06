import argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import {
  authenticate,
  authorizeRoles,
  requireOwnership,
  requireVerifiedSeller,
} from '../../src/middleware/auth.middleware.js';
import {
  SELLER_APPLICATION_STATUSES,
  USER_ROLES,
  USER_STATUSES,
  User,
} from '../../src/modules/users/user.model.js';
import {
  clearTestDatabase,
  startTestDatabase,
  stopTestDatabase,
} from '../helpers/testDb.js';

describe('Server-Side RBAC & Authorization Integration', () => {
  let app;

  beforeAll(async () => {
    await startTestDatabase();
    app = createApp({
      rateLimiters: { loginMax: 100, registerMax: 100 },
      registerTestRoutes(expressApp) {
        expressApp.get(
          '/api/v1/rbac-check/customer',
          authenticate,
          authorizeRoles(USER_ROLES.CUSTOMER),
          (req, res) => res.status(200).json({ success: true, role: req.user.role })
        );
        expressApp.get(
          '/api/v1/rbac-check/seller',
          authenticate,
          authorizeRoles(USER_ROLES.SELLER),
          (req, res) => res.status(200).json({ success: true, role: req.user.role })
        );
        expressApp.get(
          '/api/v1/rbac-check/verified-seller',
          authenticate,
          requireVerifiedSeller,
          (req, res) => res.status(200).json({ success: true })
        );
        expressApp.get(
          '/api/v1/rbac-check/admin',
          authenticate,
          authorizeRoles(USER_ROLES.ADMIN),
          (req, res) => res.status(200).json({ success: true, role: req.user.role })
        );
        expressApp.get(
          '/api/v1/rbac-check/owned/:ownerId',
          authenticate,
          requireOwnership((req) => req.params.ownerId),
          (_req, res) => res.status(200).json({ success: true })
        );
      },
    });
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  async function createVerifiedUserAndLogin({
    name,
    email,
    role,
    sellerApplicationStatus = SELLER_APPLICATION_STATUSES.NONE,
  }) {
    const password = 'WanderWise123';
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await User.create({
      name,
      email,
      normalizedEmail: email.toLowerCase(),
      passwordHash,
      role,
      sellerApplicationStatus,
      emailVerified: true,
      emailVerifiedAt: new Date(),
    });

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password });

    return {
      user,
      accessToken: loginRes.body.data.accessToken,
    };
  }

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/v1/rbac-check/customer');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('AUTHENTICATION_REQUIRED');
  });

  it('enforces CUSTOMER, SELLER, and ADMIN boundaries strictly on the server', async () => {
    const customer = await createVerifiedUserAndLogin({
      name: 'Customer One',
      email: 'cust@example.com',
      role: USER_ROLES.CUSTOMER,
    });
    const pendingSeller = await createVerifiedUserAndLogin({
      name: 'Seller Pending',
      email: 'seller.pending@example.com',
      role: USER_ROLES.SELLER,
      sellerApplicationStatus: SELLER_APPLICATION_STATUSES.PENDING_VERIFICATION,
    });
    const verifiedSeller = await createVerifiedUserAndLogin({
      name: 'Seller Verified',
      email: 'seller.ok@example.com',
      role: USER_ROLES.SELLER,
      sellerApplicationStatus: SELLER_APPLICATION_STATUSES.VERIFIED,
    });
    const admin = await createVerifiedUserAndLogin({
      name: 'Platform Admin',
      email: 'admin@example.com',
      role: USER_ROLES.ADMIN,
    });

    // Customer allowed on customer route, blocked on seller & admin
    expect(
      (
        await request(app)
          .get('/api/v1/rbac-check/customer')
          .set('Authorization', `Bearer ${customer.accessToken}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get('/api/v1/rbac-check/seller')
          .set('Authorization', `Bearer ${customer.accessToken}`)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/rbac-check/admin')
          .set('Authorization', `Bearer ${customer.accessToken}`)
      ).status
    ).toBe(403);

    // Pending seller accesses seller route, blocked on verified-seller & admin
    expect(
      (
        await request(app)
          .get('/api/v1/rbac-check/seller')
          .set('Authorization', `Bearer ${pendingSeller.accessToken}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get('/api/v1/rbac-check/verified-seller')
          .set('Authorization', `Bearer ${pendingSeller.accessToken}`)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/rbac-check/admin')
          .set('Authorization', `Bearer ${pendingSeller.accessToken}`)
      ).status
    ).toBe(403);

    // Verified seller passes requireVerifiedSeller
    expect(
      (
        await request(app)
          .get('/api/v1/rbac-check/verified-seller')
          .set('Authorization', `Bearer ${verifiedSeller.accessToken}`)
      ).status
    ).toBe(200);

    // Admin accesses admin route
    expect(
      (
        await request(app)
          .get('/api/v1/rbac-check/admin')
          .set('Authorization', `Bearer ${admin.accessToken}`)
      ).status
    ).toBe(200);
  });

  it('rejects suspended users even if they hold a previously issued valid JWT', async () => {
    const customer = await createVerifiedUserAndLogin({
      name: 'Suspended Later',
      email: 'suspend@example.com',
      role: USER_ROLES.CUSTOMER,
    });

    await User.updateOne(
      { _id: customer.user._id },
      { $set: { status: USER_STATUSES.SUSPENDED } }
    );

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${customer.accessToken}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });

  it('blocks role escalation via profile updates and enforces ownership foundation', async () => {
    const customerA = await createVerifiedUserAndLogin({
      name: 'Customer A',
      email: 'custa@example.com',
      role: USER_ROLES.CUSTOMER,
    });
    const customerB = await createVerifiedUserAndLogin({
      name: 'Customer B',
      email: 'custb@example.com',
      role: USER_ROLES.CUSTOMER,
    });

    // Attempting to inject role or status into PATCH /users/me fails Zod validation
    const escalationRes = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${customerA.accessToken}`)
      .send({ name: 'Customer A', role: 'ADMIN', status: 'ACTIVE' });
    expect(escalationRes.status).toBe(400);

    // Legitimate profile update works
    const okUpdate = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${customerA.accessToken}`)
      .send({ name: 'Customer Alpha', preferences: { theme: 'dark' } });
    expect(okUpdate.status).toBe(200);
    expect(okUpdate.body.data.user.name).toBe('Customer Alpha');
    expect(okUpdate.body.data.user.role).toBe('CUSTOMER');

    // Ownership guard allows owner, blocks other user
    const ownOk = await request(app)
      .get(`/api/v1/rbac-check/owned/${customerA.user._id}`)
      .set('Authorization', `Bearer ${customerA.accessToken}`);
    expect(ownOk.status).toBe(200);

    const otherBlocked = await request(app)
      .get(`/api/v1/rbac-check/owned/${customerA.user._id}`)
      .set('Authorization', `Bearer ${customerB.accessToken}`);
    expect(otherBlocked.status).toBe(403);
    expect(otherBlocked.body.error.code).toBe('RESOURCE_FORBIDDEN');
  });
});
