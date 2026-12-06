import argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { AuditLog } from '../../src/modules/audit/auditLog.model.js';
import { Destination, DESTINATION_STATUSES } from '../../src/modules/destinations/destination.model.js';
import { invalidateAllRecommendationCaches } from '../../src/modules/recommendations/recommendation.service.js';
import { ItineraryActivity } from '../../src/modules/trips/itineraryActivity.model.js';
import { USER_ROLES, User } from '../../src/modules/users/user.model.js';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from '../helpers/testDb.js';

describe('Phase 6: Recommendations, Similarity, Routing, Optimization & Feasibility Intelligence', () => {
  let app;

  beforeAll(async () => {
    await startTestDatabase();
    app = createApp({
      rateLimiters: { loginMax: 200, registerMax: 200, verificationMax: 200 },
    });
  });

  beforeEach(async () => {
    await clearTestDatabase();
    invalidateAllRecommendationCaches();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  async function createAndLogin(email, name, role = USER_ROLES.CUSTOMER) {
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
    const res = await request(app).post('/api/v1/auth/login').send({ email, password });
    return { user, token: res.body.data.accessToken, id: String(user._id) };
  }

  async function seedDestinations(adminId) {
    const base = {
      detailedDescription: 'Detailed verified destination record for Phase 6 intelligence testing.',
      status: DESTINATION_STATUSES.PUBLISHED,
      createdBy: adminId,
      updatedBy: adminId,
      publishedBy: adminId,
      publishedAt: new Date(),
    };

    const kyoto = await Destination.create({
      ...base,
      name: 'Kyoto',
      slug: 'kyoto-p6',
      shortDescription: 'Temples, gardens, and historic craft districts.',
      country: 'Japan',
      cityLocality: 'Kyoto',
      destinationType: 'CITY',
      categories: ['CULTURE', 'HERITAGE'],
      bestTimeToVisit: ['SPRING', 'AUTUMN'],
      latitude: 35.0116,
      longitude: 135.7681,
      indicativeBudget: { minPerDay: 90, maxPerDay: 180, currency: 'USD', isEstimate: true },
      typicalDurationDays: { min: 3, max: 5 },
      featured: true,
    });

    const nara = await Destination.create({
      ...base,
      name: 'Nara',
      slug: 'nara-p6',
      shortDescription: 'Ancient shrines and tranquil deer park.',
      country: 'Japan',
      cityLocality: 'Nara',
      destinationType: 'CITY',
      categories: ['HERITAGE', 'CULTURE'],
      bestTimeToVisit: ['SPRING', 'AUTUMN'],
      latitude: 34.6851,
      longitude: 135.8048,
      indicativeBudget: { minPerDay: 70, maxPerDay: 130, currency: 'USD', isEstimate: true },
      typicalDurationDays: { min: 1, max: 2 },
    });

    const zermatt = await Destination.create({
      ...base,
      name: 'Zermatt',
      slug: 'zermatt-p6',
      shortDescription: 'High alpine peaks and winter adventure trails.',
      country: 'Switzerland',
      cityLocality: 'Zermatt',
      destinationType: 'MOUNTAIN',
      categories: ['ALPINE', 'ADVENTURE'],
      bestTimeToVisit: ['WINTER'],
      latitude: 46.0207,
      longitude: 7.7491,
      indicativeBudget: { minPerDay: 260, maxPerDay: 450, currency: 'USD', isEstimate: true },
      typicalDurationDays: { min: 3, max: 6 },
    });

    const draftDest = await Destination.create({
      ...base,
      name: 'Secret Draft',
      slug: 'secret-draft-p6',
      shortDescription: 'Unpublished destination that must never be recommended.',
      country: 'Japan',
      destinationType: 'CITY',
      categories: ['CULTURE'],
      status: DESTINATION_STATUSES.DRAFT,
    });

    return { kyoto, nara, zermatt, draftDest };
  }

  it('supports cold-start discovery, travel preferences, hard constraints, feedback, and similarity', async () => {
    const admin = await createAndLogin('p6-admin@test.dev', 'Admin', USER_ROLES.ADMIN);
    const customer = await createAndLogin('p6-cust@test.dev', 'Traveler');
    const { kyoto, draftDest } = await seedDestinations(admin.user._id);

    // Cold-start anonymous discovery
    const coldRes = await request(app).get('/api/v1/recommendations/destinations');
    expect(coldRes.status).toBe(200);
    expect(coldRes.body.data.isColdStart).toBe(true);
    expect(coldRes.body.data.mode).toBe('GENERAL_DISCOVERY');
    const coldIds = coldRes.body.data.items.map((i) => i.destination.id);
    expect(coldIds).not.toContain(String(draftDest._id));

    // Update travel preferences with hard budget constraint (maxPerDay: 160 -> excludes Zermatt)
    const prefRes = await request(app)
      .put('/api/v1/users/me/travel-preferences')
      .set('Authorization', `Bearer ${customer.token}`)
      .send({
        preferredCategories: ['CULTURE', 'HERITAGE'],
        preferredBudget: { maxPerDay: 160, currency: 'USD' },
      });
    expect(prefRes.status).toBe(200);

    const persRes = await request(app)
      .get('/api/v1/recommendations/destinations')
      .set('Authorization', `Bearer ${customer.token}`);
    expect(persRes.status).toBe(200);
    expect(persRes.body.data.isColdStart).toBe(false);
    const persIds = persRes.body.data.items.map((i) => i.destination.id);
    expect(persIds).toContain(String(kyoto._id));
    expect(persRes.body.data.items[0].reasons.length).toBeGreaterThan(0);

    // Dismiss Kyoto and verify it is excluded on next recommendation fetch
    const fbRes = await request(app)
      .post('/api/v1/recommendations/feedback')
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ destinationId: String(kyoto._id), action: 'DISMISSED', source: 'DISCOVERY' });
    expect(fbRes.status).toBe(201);

    const afterDismiss = await request(app)
      .get('/api/v1/recommendations/destinations')
      .set('Authorization', `Bearer ${customer.token}`);
    const afterIds = afterDismiss.body.data.items.map((i) => i.destination.id);
    expect(afterIds).not.toContain(String(kyoto._id));

    // Similar destinations (excludes Kyoto and unpublished Draft)
    const simRes = await request(app).get(`/api/v1/recommendations/similar/${kyoto._id}`);
    expect(simRes.status).toBe(200);
    const simIds = simRes.body.data.items.map((i) => i.destination.id);
    expect(simIds).not.toContain(String(kyoto._id));
    expect(simIds).not.toContain(String(draftDest._id));
    expect(simRes.body.data.items[0].reasons.length).toBeGreaterThan(0);
  });

  it('supports routing, caching, multi-stop & itinerary optimization with confirmation, feasibility, and IDOR protection', async () => {
    const admin = await createAndLogin('p6-admin2@test.dev', 'Admin', USER_ROLES.ADMIN);
    const owner = await createAndLogin('p6-owner@test.dev', 'Owner');
    const stranger = await createAndLogin('p6-stranger@test.dev', 'Stranger');
    await seedDestinations(admin.user._id);

    // Invalid coordinates & unsupported mode rejected
    const badCoords = await request(app)
      .post('/api/v1/routing/calculate')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        points: [
          { lat: 120, lng: 10 },
          { lat: 35, lng: 135 },
        ],
        mode: 'DRIVING',
      });
    expect(badCoords.status).toBe(400);

    const badMode = await request(app)
      .post('/api/v1/routing/calculate')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        points: [
          { lat: 35.01, lng: 135.76 },
          { lat: 34.68, lng: 135.8 },
        ],
        mode: 'TELEPORT',
      });
    expect(badMode.status).toBe(400);

    // Valid route & cache verification
    const route1 = await request(app)
      .post('/api/v1/routing/calculate')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        points: [
          { lat: 35.0116, lng: 135.7681 },
          { lat: 34.6851, lng: 135.8048 },
        ],
        mode: 'DRIVING',
      });
    expect(route1.status).toBe(200);
    expect(route1.body.data.route.available).toBe(true);
    expect(route1.body.data.route.cached).toBe(false);

    const route2 = await request(app)
      .post('/api/v1/routing/calculate')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        points: [
          { lat: 35.0116, lng: 135.7681 },
          { lat: 34.6851, lng: 135.8048 },
        ],
        mode: 'DRIVING',
      });
    expect(route2.status).toBe(200);
    expect(route2.body.data.route.cached).toBe(true);

    // Create trip + activities, preview optimization (does NOT mutate DB), then apply
    const tripRes = await request(app)
      .post('/api/v1/trips')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Kansai Route Trip',
        startDate: '2027-06-01',
        endDate: '2027-06-03',
        travelerCount: 2,
        budget: { estimatedTotal: 500, currency: 'USD' },
      });
    const tripId = tripRes.body.data.trip.id;

    const itinRes = await request(app)
      .get(`/api/v1/trips/${tripId}/itinerary`)
      .set('Authorization', `Bearer ${owner.token}`);
    const day1Id = itinRes.body.data.days[0].id;

    const a1 = await request(app)
      .post(`/api/v1/trips/${tripId}/itinerary/activities`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ dayId: day1Id, title: 'Afternoon Shrine', startTime: '14:00' });
    const a2 = await request(app)
      .post(`/api/v1/trips/${tripId}/itinerary/activities`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ dayId: day1Id, title: 'Morning Market', startTime: '09:00' });
    const a1Id = a1.body.data.activity.id;
    const a2Id = a2.body.data.activity.id;

    // Preview optimization
    const optPreview = await request(app)
      .post(`/api/v1/trips/${tripId}/itinerary/optimize`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ dayId: day1Id });
    expect(optPreview.status).toBe(200);
    expect(optPreview.body.data.requiresConfirmation).toBe(true);
    expect(optPreview.body.data.proposedOrder).toEqual([a2Id, a1Id]);

    // Verify DB order was NOT mutated before confirmation
    const beforeApply = await ItineraryActivity.find({ tripId, dayId: day1Id }).sort({ order: 1 });
    expect(beforeApply.map((x) => String(x._id))).toEqual([a1Id, a2Id]);

    // Apply optimization explicitly
    const applyRes = await request(app)
      .post(`/api/v1/trips/${tripId}/itinerary/optimize/apply`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ dayId: day1Id, orderedActivityIds: optPreview.body.data.proposedOrder });
    expect(applyRes.status).toBe(200);

    const afterApply = await ItineraryActivity.find({ tripId, dayId: day1Id }).sort({ order: 1 });
    expect(afterApply.map((x) => String(x._id))).toEqual([a2Id, a1Id]);

    const audits = await AuditLog.find({ entityId: tripId, action: 'TRIP_UPDATED' });
    expect(audits.length).toBeGreaterThanOrEqual(1);

    // Multi-stop route optimization preview
    const routeOpt = await request(app)
      .post(`/api/v1/trips/${tripId}/route/optimize`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        stops: [
          { id: 's1', label: 'Start', lat: 35.0, lng: 135.0 },
          { id: 's2', label: 'Far', lat: 35.5, lng: 136.0 },
          { id: 's3', label: 'Near', lat: 35.1, lng: 135.1 },
        ],
        mode: 'DRIVING',
      });
    expect(routeOpt.status).toBe(200);
    expect(routeOpt.body.data.requiresConfirmation).toBe(true);

    // Feasibility check
    const feasRes = await request(app)
      .get(`/api/v1/trips/${tripId}/feasibility`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(feasRes.status).toBe(200);
    expect(Array.isArray(feasRes.body.data.observations)).toBe(true);

    // Trip recommendations & IDOR block for stranger
    const tripRecs = await request(app)
      .get(`/api/v1/trips/${tripId}/recommendations`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(tripRecs.status).toBe(200);

    const strangerBlocked = await request(app)
      .get(`/api/v1/trips/${tripId}/recommendations`)
      .set('Authorization', `Bearer ${stranger.token}`);
    expect(strangerBlocked.status).toBe(403);
  });

  it('invalidates recommendation and similarity caches when destinations are archived, updated, or published', async () => {
    const admin = await createAndLogin('admin-cache@example.com', 'Admin Cache', USER_ROLES.ADMIN);
    const customer = await createAndLogin('cust-cache@example.com', 'Customer Cache');

    const destA = await Destination.create({
      name: 'Alpha Kyoto',
      slug: 'alpha-kyoto',
      shortDescription: 'Cultural heritage city with historic shrines.',
      detailedDescription: 'Detailed heritage guide for Alpha Kyoto temples and gardens.',
      country: 'Japan',
      destinationType: 'CITY',
      categories: ['CULTURE', 'HERITAGE'],
      status: DESTINATION_STATUSES.PUBLISHED,
      publishedAt: new Date(),
      createdBy: admin.id,
    });
    const destB = await Destination.create({
      name: 'Beta Nara',
      slug: 'beta-nara',
      shortDescription: 'Historic shrines and deer park in Japan.',
      detailedDescription: 'Detailed heritage guide for Beta Nara parks and shrines.',
      country: 'Japan',
      destinationType: 'CITY',
      categories: ['CULTURE', 'HERITAGE'],
      status: DESTINATION_STATUSES.PUBLISHED,
      publishedAt: new Date(),
      createdBy: admin.id,
    });

    // 1. Populate both recommendationCache and similarityCache
    const rec1 = await request(app)
      .get('/api/v1/recommendations/destinations')
      .set('Authorization', `Bearer ${customer.token}`);
    expect(rec1.status).toBe(200);
    expect(rec1.body.data.items.map((i) => i.destination.slug)).toContain('beta-nara');

    const sim1 = await request(app).get(`/api/v1/recommendations/similar/${destA._id}`);
    expect(sim1.status).toBe(200);
    expect(sim1.body.data.items.map((i) => i.destination.slug)).toContain('beta-nara');

    // Confirm cached hit first
    const recCached = await request(app)
      .get('/api/v1/recommendations/destinations')
      .set('Authorization', `Bearer ${customer.token}`);
    expect(recCached.body.data.cached).toBe(true);

    // 2. Archive Beta Nara -> both recommendation and similarity caches must invalidate immediately
    await request(app)
      .patch(`/api/v1/admin/destinations/${destB._id}/archive`)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);

    const recAfterArchive = await request(app)
      .get('/api/v1/recommendations/destinations')
      .set('Authorization', `Bearer ${customer.token}`);
    expect(recAfterArchive.body.data.cached).toBe(false);
    expect(recAfterArchive.body.data.items.map((i) => i.destination.slug)).not.toContain('beta-nara');

    const simAfterArchive = await request(app).get(`/api/v1/recommendations/similar/${destA._id}`);
    expect(simAfterArchive.body.data.cached).toBe(false);
    expect(simAfterArchive.body.data.items.map((i) => i.destination.slug)).not.toContain('beta-nara');

    // 3. Update Alpha Kyoto -> invalidates cache
    await request(app)
      .patch(`/api/v1/admin/destinations/${destA._id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'Alpha Kyoto Updated' })
      .expect(200);

    const recAfterUpdate = await request(app)
      .get('/api/v1/recommendations/destinations')
      .set('Authorization', `Bearer ${customer.token}`);
    expect(recAfterUpdate.body.data.cached).toBe(false);
    expect(recAfterUpdate.body.data.items[0].destination.name).toBe('Alpha Kyoto Updated');

    // 4. Create & publish a new destination -> invalidates cache
    const createdC = await request(app)
      .post('/api/v1/admin/destinations')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        name: 'Gamma Kanazawa',
        slug: 'gamma-kanazawa',
        shortDescription: 'Traditional garden and craft district in Japan.',
        detailedDescription: 'Detailed heritage guide for Gamma Kanazawa gardens and districts.',
        country: 'Japan',
        destinationType: 'CITY',
        categories: ['CULTURE'],
      })
      .expect(201);

    await request(app)
      .patch(`/api/v1/admin/destinations/${createdC.body.data.destination.id}/publish`)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);

    const recAfterPublish = await request(app)
      .get('/api/v1/recommendations/destinations')
      .set('Authorization', `Bearer ${customer.token}`);
    expect(recAfterPublish.body.data.cached).toBe(false);
    expect(recAfterPublish.body.data.items.map((i) => i.destination.slug)).toContain('gamma-kanazawa');
  });
});
