import argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.js';
import { USER_ROLES, User } from '../../users/user.model.js';
import { Destination } from '../../destinations/destination.model.js';
import { runTravelDataSeed } from '../seed/seedTravelData.js';
import {
  clearTestDatabase,
  startTestDatabase,
  stopTestDatabase,
} from '../../../../tests/helpers/testDb.js';

describe('Travel Knowledge Platform (Checkpoint 2): Models, Public API, Admin API & Seed', () => {
  let app;

  beforeAll(async () => {
    await startTestDatabase();
    app = createApp({ rateLimiters: { loginMax: 100, registerMax: 100 } });
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  async function createAndLogin({ name, email, role }) {
    const password = 'WanderWise123';
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await User.create({
      name,
      email,
      normalizedEmail: email.toLowerCase(),
      passwordHash,
      role,
      emailVerified: true,
      emailVerifiedAt: new Date(),
    });
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password });
    return { user, token: loginRes.body.data.accessToken };
  }

  it('seeds India-first dataset idempotently and preserves admin-edited records', async () => {
    const { user: admin } = await createAndLogin({
      name: 'Admin',
      email: 'admin@wanderwise.test',
      role: USER_ROLES.ADMIN,
    });

    const first = await runTravelDataSeed({ adminId: admin._id, publish: true });
    expect(first.activities.created).toBe(11);
    expect(first.destinations.created).toBe(33);
    expect(first.attractions.created).toBe(10);
    expect(first.guides.created).toBe(4);
    expect(first.budgets.created).toBe(5);
    expect(first.itineraries.created).toBe(3);

    // Admin edits Jaipur shortDescription via document.save()
    const jaipurDoc = await Destination.findOne({ slug: 'jaipur-rajasthan' });
    jaipurDoc.shortDescription = 'Admin-curated Pink City heritage overview.';
    await jaipurDoc.save();

    const second = await runTravelDataSeed({ adminId: admin._id, publish: true });
    expect(second.destinations.created).toBe(0);
    expect(second.destinations.skipped).toBe(33);
    expect(second.attractions.created).toBe(0);
    expect(second.attractions.skipped).toBe(10);

    const jaipur = await Destination.findOne({ slug: 'jaipur-rajasthan' }).lean();
    expect(jaipur.shortDescription).toBe('Admin-curated Pink City heritage overview.');
    expect(jaipur.provenance.classification).toBe('EXTERNALLY_SOURCED');
  });

  it('serves published travel-data endpoints with filters and hides unpublished/private fields', async () => {
    const { user: admin, token: adminToken } = await createAndLogin({
      name: 'Admin',
      email: 'admin@wanderwise.test',
      role: USER_ROLES.ADMIN,
    });
    await runTravelDataSeed({ adminId: admin._id, publish: true });

    const listRes = await request(app)
      .get('/api/v1/travel-data/destinations')
      .query({ country: 'India', state: 'Rajasthan', budgetLevel: 'MODERATE', limit: 10 });
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.items.length).toBeGreaterThanOrEqual(3);

    const jaipurRes = await request(app).get('/api/v1/travel-data/destinations/jaipur-rajasthan');
    expect(jaipurRes.status).toBe(200);
    expect(jaipurRes.body.data.destination.name).toBe('Jaipur');
    expect(jaipurRes.body.data.attractions.length).toBeGreaterThanOrEqual(2);
    expect(jaipurRes.body.data.guides.length).toBeGreaterThanOrEqual(1);
    expect(jaipurRes.body.data.budgets[0].isEstimate).toBe(true);
    expect(jaipurRes.body.data.sampleItineraries.length).toBe(1);
    expect(jaipurRes.body.data.attractions[0].sourceMetadata.verificationNotes).toBeUndefined();

    const destId = jaipurRes.body.data.destination.id || jaipurRes.body.data.destination._id;

    // Admin creates a DRAFT attraction -> must NOT appear publicly
    const draftRes = await request(app)
      .post('/api/v1/admin/travel-data/attractions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Nahargarh Stepwell',
        destinationId: destId,
        shortDescription: 'Quiet hilltop stepwell overlooking Jaipur.',
        description: 'Historic rainwater harvesting stepwell adjacent to Nahargarh Fort.',
        category: 'HISTORICAL',
        sourceMetadata: {
          sourceType: 'CURATED',
          verificationNotes: 'Internal editorial note that must stay private',
        },
      });
    if (draftRes.status !== 201) {
      throw new Error(`Expected 201, got ${draftRes.status}: ${JSON.stringify(draftRes.body)}`);
    }
    expect(draftRes.status).toBe(201);
    const draftId = draftRes.body.data.item._id;

    const pubAttrBefore = await request(app).get(
      `/api/v1/travel-data/destinations/${destId}/attractions`
    );
    expect(pubAttrBefore.body.data.items.some((a) => a.name === 'Nahargarh Stepwell')).toBe(false);

    // Publish -> now visible publicly without verificationNotes
    const pubRes = await request(app)
      .patch(`/api/v1/admin/travel-data/attractions/${draftId}/publish`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pubRes.status).toBe(200);

    const pubAttrAfter = await request(app).get(
      `/api/v1/travel-data/destinations/${destId}/attractions`
    );
    const found = pubAttrAfter.body.data.items.find((a) => a.name === 'Nahargarh Stepwell');
    expect(found).toBeDefined();
    expect(found.sourceMetadata.verificationNotes).toBeUndefined();

    // Activities endpoint
    const actRes = await request(app).get('/api/v1/travel-data/activities');
    expect(actRes.status).toBe(200);
    expect(actRes.body.data.items.length).toBe(11);

    // Invalid ID rejected cleanly
    const badIdRes = await request(app).get('/api/v1/travel-data/destinations/not-an-id/guides');
    expect(badIdRes.status).toBe(400);
  });

  it('rejects non-admin writes to admin travel-data endpoints', async () => {
    const { token: customerToken } = await createAndLogin({
      name: 'Customer',
      email: 'cust@wanderwise.test',
      role: USER_ROLES.CUSTOMER,
    });

    const res = await request(app)
      .post('/api/v1/admin/travel-data/activities')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ key: 'climbing', name: 'Climbing' });
    expect(res.status).toBe(403);
  });
});
