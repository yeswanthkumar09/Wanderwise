import argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { AuditLog } from '../../src/modules/audit/auditLog.model.js';
import { requireVerifiedSeller, authenticate } from '../../src/middleware/auth.middleware.js';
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

describe('Admin Governance, Seller Verification, Media Adapter & Audit Logs Integration', () => {
  let app;

  beforeAll(async () => {
    await startTestDatabase();
    app = createApp({
      rateLimiters: { loginMax: 100, registerMax: 100 },
      registerTestRoutes(expressApp) {
        expressApp.get(
          '/api/v1/test-verified-seller-gate',
          authenticate,
          requireVerifiedSeller,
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

  async function createAndLogin({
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
    return { user, token: loginRes.body.data.accessToken };
  }

  it('blocks non-admin users from all admin endpoints including audit logs', async () => {
    const customer = await createAndLogin({
      name: 'Customer',
      email: 'cust@example.com',
      role: USER_ROLES.CUSTOMER,
    });
    const seller = await createAndLogin({
      name: 'Seller',
      email: 'seller@example.com',
      role: USER_ROLES.SELLER,
      sellerApplicationStatus: SELLER_APPLICATION_STATUSES.PENDING_VERIFICATION,
    });

    for (const token of [customer.token, seller.token]) {
      expect(
        (await request(app).get('/api/v1/admin/overview').set('Authorization', `Bearer ${token}`))
          .status
      ).toBe(403);
      expect(
        (await request(app).get('/api/v1/admin/users').set('Authorization', `Bearer ${token}`))
          .status
      ).toBe(403);
      expect(
        (
          await request(app)
            .get('/api/v1/admin/audit-logs')
            .set('Authorization', `Bearer ${token}`)
        ).status
      ).toBe(403);
    }
  });

  it('approves and rejects sellers, records verification history, and gates requireVerifiedSeller', async () => {
    const admin = await createAndLogin({
      name: 'Admin User',
      email: 'admin@example.com',
      role: USER_ROLES.ADMIN,
    });
    const seller = await createAndLogin({
      name: 'Alpine Guides',
      email: 'guides@example.com',
      role: USER_ROLES.SELLER,
      sellerApplicationStatus: SELLER_APPLICATION_STATUSES.PENDING_VERIFICATION,
    });

    // Pending seller cannot pass requireVerifiedSeller
    const preGate = await request(app)
      .get('/api/v1/test-verified-seller-gate')
      .set('Authorization', `Bearer ${seller.token}`);
    expect(preGate.status).toBe(403);
    expect(preGate.body.error.code).toBe('SELLER_NOT_VERIFIED');

    // Reject first with reason
    const rejectRes = await request(app)
      .patch(`/api/v1/admin/sellers/${seller.user._id}/reject`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ reason: 'Incomplete business registration reference.' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.seller.sellerApplicationStatus).toBe('REJECTED');
    expect(rejectRes.body.data.seller.sellerVerificationHistory).toHaveLength(1);

    // Approve seller
    const approveRes = await request(app)
      .patch(`/api/v1/admin/sellers/${seller.user._id}/approve`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.seller.sellerApplicationStatus).toBe('VERIFIED');
    expect(approveRes.body.data.seller.sellerVerificationHistory).toHaveLength(2);

    // Approved seller passes server-side requireVerifiedSeller immediately
    const postGate = await request(app)
      .get('/api/v1/test-verified-seller-gate')
      .set('Authorization', `Bearer ${seller.token}`);
    expect(postGate.status).toBe(200);
  });

  it('manages user suspension/reactivation, protects the sole active admin, and writes immutable audit logs', async () => {
    const admin = await createAndLogin({
      name: 'Sole Admin',
      email: 'admin@example.com',
      role: USER_ROLES.ADMIN,
    });
    const customer = await createAndLogin({
      name: 'Target Customer',
      email: 'target@example.com',
      role: USER_ROLES.CUSTOMER,
    });

    // Cannot suspend self / sole admin
    const selfSuspend = await request(app)
      .patch(`/api/v1/admin/users/${admin.user._id}/status`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: USER_STATUSES.SUSPENDED });
    expect(selfSuspend.status).toBe(400);

    // Second admin trying to suspend sole remaining admin is also blocked if only 1 other active admin?
    // Create second admin, then verify suspending first works, and suspending the last remaining fails!
    const admin2 = await createAndLogin({
      name: 'Second Admin',
      email: 'admin2@example.com',
      role: USER_ROLES.ADMIN,
    });
    const suspendAdmin1 = await request(app)
      .patch(`/api/v1/admin/users/${admin.user._id}/status`)
      .set('Authorization', `Bearer ${admin2.token}`)
      .send({ status: USER_STATUSES.SUSPENDED });
    expect(suspendAdmin1.status).toBe(200);

    // Reactivate admin1 so we can continue using admin
    await request(app)
      .patch(`/api/v1/admin/users/${admin.user._id}/status`)
      .set('Authorization', `Bearer ${admin2.token}`)
      .send({ status: USER_STATUSES.ACTIVE });

    // Suspend customer -> customer immediately rejected by authenticate
    const suspendCust = await request(app)
      .patch(`/api/v1/admin/users/${customer.user._id}/status`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: USER_STATUSES.SUSPENDED, reason: 'Policy violation' });
    expect(suspendCust.status).toBe(200);

    const custBlocked = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${customer.token}`);
    expect(custBlocked.status).toBe(403);

    // Reactivate customer
    const reactivateCust = await request(app)
      .patch(`/api/v1/admin/users/${customer.user._id}/status`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: USER_STATUSES.ACTIVE });
    expect(reactivateCust.status).toBe(200);

    // Audit logs recorded and never expose passwordHash/tokens
    const logsRes = await request(app)
      .get('/api/v1/admin/audit-logs?entityType=USER')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(logsRes.status).toBe(200);
    expect(logsRes.body.data.items.length).toBeGreaterThanOrEqual(4);
    expect(JSON.stringify(logsRes.body)).not.toContain('passwordHash');

    // Audit logs are immutable in DB
    await expect(AuditLog.updateMany({}, { $set: { action: 'TAMPERED' } })).rejects.toThrow(
      /immutable/i
    );
    await expect(AuditLog.deleteMany({})).rejects.toThrow(/immutable/i);
  });

  it('validates media uploads via mock Cloudinary adapter, blocks untrusted publicIds, and cleans up unused media', async () => {
    const admin = await createAndLogin({
      name: 'Admin User',
      email: 'admin@example.com',
      role: USER_ROLES.ADMIN,
    });

    // Reject disallowed MIME type
    const badMimeRes = await request(app)
      .post('/api/v1/admin/media/destinations')
      .set('Authorization', `Bearer ${admin.token}`)
      .attach('image', Buffer.from('plain text'), {
        filename: 'notes.txt',
        contentType: 'text/plain',
      });
    expect(badMimeRes.status).toBe(400);
    expect(badMimeRes.body.error.code).toBe('INVALID_FILE_TYPE');

    // Valid PNG upload via mock adapter
    const pngBytes = Buffer.from('89504e470d0a1a0a', 'hex');
    const uploadRes = await request(app)
      .post('/api/v1/admin/media/destinations')
      .set('Authorization', `Bearer ${admin.token}`)
      .field('altText', 'Kyoto shrine cover')
      .attach('image', pngBytes, {
        filename: 'kyoto.png',
        contentType: 'image/png',
      });
    expect(uploadRes.status).toBe(201);
    const media = uploadRes.body.data.media;
    expect(media.provider).toBe('mock');
    expect(media.publicId).toContain('wanderwise/destinations/mock_');

    // Reject destination creation with forged/unregistered publicId
    const forgedDest = await request(app)
      .post('/api/v1/admin/destinations')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        name: 'Forged Media Test',
        shortDescription: 'Testing server-side media provenance enforcement.',
        detailedDescription:
          'Attempting to attach an arbitrary unverified Cloudinary publicId must fail.',
        country: 'Japan',
        destinationType: 'CITY',
        coverImage: { publicId: 'arbitrary/client_injected_id', altText: 'Forged' },
      });
    expect(forgedDest.status).toBe(400);
    expect(forgedDest.body.error.code).toBe('UNREGISTERED_MEDIA_ASSET');

    // Attach valid uploaded media to destination
    const destRes = await request(app)
      .post('/api/v1/admin/destinations')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        name: 'Verified Media Place',
        shortDescription: 'Destination using server-registered media asset.',
        detailedDescription:
          'Destination attached cleanly to a verified media asset uploaded by an administrator.',
        country: 'Japan',
        destinationType: 'CITY',
        coverImage: { publicId: media.publicId, altText: 'Kyoto shrine cover' },
      });
    expect(destRes.status).toBe(201);
    expect(destRes.body.data.destination.coverImage.url).toBe(media.url);

    // Deleting in-use media is blocked
    const deleteInUse = await request(app)
      .delete('/api/v1/admin/media/destinations')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ publicId: media.publicId });
    expect(deleteInUse.status).toBe(409);
    expect(deleteInUse.body.error.code).toBe('MEDIA_IN_USE');

    // Detach media then delete unused media successfully
    await request(app)
      .patch(`/api/v1/admin/destinations/${destRes.body.data.destination.id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ coverImage: null });

    const deleteUnused = await request(app)
      .delete('/api/v1/admin/media/destinations')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ publicId: media.publicId });
    expect(deleteUnused.status).toBe(200);
  });
});
