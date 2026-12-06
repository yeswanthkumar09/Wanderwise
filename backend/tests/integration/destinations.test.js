import argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { resetEnvCache } from '../../src/config/env.js';
import { Destination, DESTINATION_STATUSES } from '../../src/modules/destinations/destination.model.js';
import { SavedDestination } from '../../src/modules/destinations/savedDestination.model.js';
import { USER_ROLES, User } from '../../src/modules/users/user.model.js';
import {
  clearTestDatabase,
  startTestDatabase,
  stopTestDatabase,
} from '../helpers/testDb.js';

describe('Destinations Public Discovery, Lifecycle & Saved Destinations Integration', () => {
  let app;

  beforeAll(async () => {
    await startTestDatabase();
    app = createApp({
      rateLimiters: { loginMax: 100, registerMax: 100 },
    });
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

  function sampleDestinationPayload(overrides = {}) {
    return {
      name: 'Kyoto Cultural Basin',
      shortDescription:
        'Historic temple districts, bamboo groves, and seasonal gardens across Kyoto.',
      detailedDescription:
        'Kyoto preserves centuries of wooden architecture, hillside shrines, and regional transit links across Kansai.',
      country: 'Japan',
      stateProvince: 'Kyoto Prefecture',
      cityLocality: 'Kyoto',
      destinationType: 'CULTURAL_SITE',
      categories: ['CULTURE', 'HERITAGE'],
      bestTimeToVisit: ['SPRING', 'AUTUMN'],
      latitude: 35.0116,
      longitude: 135.7681,
      indicativeBudget: {
        minPerDay: 90,
        maxPerDay: 200,
        currency: 'USD',
        basisNote: 'Estimated daily range',
      },
      typicalDurationDays: { min: 3, max: 5 },
      knownAttractions: [{ name: 'Fushimi Inari', summary: 'Mountain shrine trail', category: 'HERITAGE' }],
      travelTips: ['Start early at popular hillside shrines.'],
      featured: true,
      ...overrides,
    };
  }

  it('creates, validates, detects duplicate slugs, and keeps DRAFT/PENDING_REVIEW/REJECTED/ARCHIVED hidden from public APIs', async () => {
    const admin = await createAndLogin({
      name: 'Admin User',
      email: 'admin@example.com',
      role: USER_ROLES.ADMIN,
    });

    // Validation failure (short description too brief, mismatched lat/lng)
    const invalidRes = await request(app)
      .post('/api/v1/admin/destinations')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        name: 'Bad',
        shortDescription: 'short',
        detailedDescription: 'Too short',
        country: 'JP',
        destinationType: 'CITY',
        latitude: 35.0,
      });
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.error.code).toBe('VALIDATION_ERROR');

    // Valid DRAFT creation
    const createRes = await request(app)
      .post('/api/v1/admin/destinations')
      .set('Authorization', `Bearer ${admin.token}`)
      .send(sampleDestinationPayload());
    expect(createRes.status).toBe(201);
    const created = createRes.body.data.destination;
    expect(created.status).toBe(DESTINATION_STATUSES.DRAFT);
    expect(created.slug).toBe('kyoto-cultural-basin');

    // Duplicate slug rejected
    const dupRes = await request(app)
      .post('/api/v1/admin/destinations')
      .set('Authorization', `Bearer ${admin.token}`)
      .send(sampleDestinationPayload({ slug: 'kyoto-cultural-basin' }));
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('DUPLICATE_SLUG');

    // Public API must NOT leak DRAFT
    const publicListDraft = await request(app).get('/api/v1/destinations');
    expect(publicListDraft.status).toBe(200);
    expect(publicListDraft.body.data.items).toHaveLength(0);

    const publicSlugDraft = await request(app).get(`/api/v1/destinations/${created.slug}`);
    expect(publicSlugDraft.status).toBe(404);

    // Publish -> becomes visible publicly
    const publishRes = await request(app)
      .patch(`/api/v1/admin/destinations/${created.id}/publish`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(publishRes.status).toBe(200);
    expect(publishRes.body.data.destination.status).toBe(DESTINATION_STATUSES.PUBLISHED);

    const publicAfterPublish = await request(app).get(`/api/v1/destinations/${created.slug}`);
    expect(publicAfterPublish.status).toBe(200);
    expect(publicAfterPublish.body.data.destination.name).toBe('Kyoto Cultural Basin');

    // Archive -> disappears from public discovery
    const archiveRes = await request(app)
      .patch(`/api/v1/admin/destinations/${created.id}/archive`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.data.destination.status).toBe(DESTINATION_STATUSES.ARCHIVED);

    const publicAfterArchive = await request(app).get('/api/v1/destinations');
    expect(publicAfterArchive.body.data.items).toHaveLength(0);
  });

  it('supports rejection workflow with mandatory reason and prefers archival over deletion when previously published', async () => {
    const admin = await createAndLogin({
      name: 'Admin User',
      email: 'admin@example.com',
      role: USER_ROLES.ADMIN,
    });

    const pendingRes = await request(app)
      .post('/api/v1/admin/destinations')
      .set('Authorization', `Bearer ${admin.token}`)
      .send(sampleDestinationPayload({ status: DESTINATION_STATUSES.PENDING_REVIEW }));
    const id = pendingRes.body.data.destination.id;

    const rejectMissingReason = await request(app)
      .patch(`/api/v1/admin/destinations/${id}/reject`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ reason: 'no' });
    expect(rejectMissingReason.status).toBe(400);

    const rejectRes = await request(app)
      .patch(`/api/v1/admin/destinations/${id}/reject`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ reason: 'Needs verified coordinate provenance before publishing.' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.destination.status).toBe(DESTINATION_STATUSES.REJECTED);

    // Publish, then attempt DELETE -> archives instead of hard-deleting
    await request(app)
      .patch(`/api/v1/admin/destinations/${id}/publish`)
      .set('Authorization', `Bearer ${admin.token}`);
    const deletePublishedRes = await request(app)
      .delete(`/api/v1/admin/destinations/${id}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(deletePublishedRes.status).toBe(200);
    expect(deletePublishedRes.body.data.outcome).toBe('archived');
    expect(await Destination.findById(id)).toBeTruthy();

    // Unreferenced DRAFT -> permanently deleted
    const draftRes = await request(app)
      .post('/api/v1/admin/destinations')
      .set('Authorization', `Bearer ${admin.token}`)
      .send(sampleDestinationPayload({ name: 'Draft Only Place', slug: 'draft-only-place' }));
    const draftId = draftRes.body.data.destination.id;

    const deleteDraftRes = await request(app)
      .delete(`/api/v1/admin/destinations/${draftId}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(deleteDraftRes.status).toBe(200);
    expect(deleteDraftRes.body.data.outcome).toBe('deleted');
    expect(await Destination.findById(draftId)).toBeNull();
  });

  it('supports search, filtering, pagination, sorting, and geospatial filtering on published destinations', async () => {
    const admin = await createAndLogin({
      name: 'Admin User',
      email: 'admin@example.com',
      role: USER_ROLES.ADMIN,
    });

    const fixtures = [
      sampleDestinationPayload({
        name: 'Kyoto',
        slug: 'kyoto',
        country: 'Japan',
        stateProvince: 'Kyoto Prefecture',
        cityLocality: 'Kyoto',
        destinationType: 'CULTURAL_SITE',
        categories: ['CULTURE', 'HERITAGE'],
        bestTimeToVisit: ['SPRING', 'AUTUMN'],
        indicativeBudget: { minPerDay: 90, maxPerDay: 200, currency: 'USD' },
        latitude: 35.0116,
        longitude: 135.7681,
        featured: true,
      }),
      sampleDestinationPayload({
        name: 'Banff Alpine',
        slug: 'banff-alpine',
        country: 'Canada',
        stateProvince: 'Alberta',
        cityLocality: 'Banff',
        destinationType: 'NATURE_RESERVE',
        categories: ['NATURE', 'ALPINE'],
        bestTimeToVisit: ['SUMMER'],
        indicativeBudget: { minPerDay: 180, maxPerDay: 350, currency: 'USD' },
        latitude: 51.4968,
        longitude: -115.9281,
        featured: false,
      }),
      sampleDestinationPayload({
        name: 'Reykjavik Coast',
        slug: 'reykjavik-coast',
        country: 'Iceland',
        stateProvince: 'Capital Region',
        cityLocality: 'Reykjavik',
        destinationType: 'COASTAL',
        categories: ['NATURE', 'COASTAL'],
        bestTimeToVisit: ['SUMMER', 'WINTER'],
        indicativeBudget: { minPerDay: 220, maxPerDay: 400, currency: 'USD' },
        latitude: 64.1466,
        longitude: -21.9426,
        featured: false,
      }),
    ];

    for (const item of fixtures) {
      const created = await request(app)
        .post('/api/v1/admin/destinations')
        .set('Authorization', `Bearer ${admin.token}`)
        .send(item);
      await request(app)
        .patch(`/api/v1/admin/destinations/${created.body.data.destination.id}/publish`)
        .set('Authorization', `Bearer ${admin.token}`);
    }

    // Search by city/country
    const searchRes = await request(app).get('/api/v1/destinations?q=Banff');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.items).toHaveLength(1);
    expect(searchRes.body.data.items[0].slug).toBe('banff-alpine');

    // Filter by category + maxBudget
    const filterRes = await request(app).get(
      '/api/v1/destinations?category=NATURE&maxBudget=190'
    );
    expect(filterRes.status).toBe(200);
    expect(filterRes.body.data.items.map((d) => d.slug)).toEqual(['banff-alpine']);

    // Pagination + sorting
    const page1 = await request(app).get('/api/v1/destinations?sort=name_asc&page=1&limit=2');
    expect(page1.status).toBe(200);
    expect(page1.body.data.items.map((d) => d.name)).toEqual(['Banff Alpine', 'Kyoto']);
    expect(page1.body.meta.total).toBe(3);
    expect(page1.body.meta.totalPages).toBe(2);

    const page2 = await request(app).get('/api/v1/destinations?sort=name_asc&page=2&limit=2');
    expect(page2.body.data.items.map((d) => d.name)).toEqual(['Reykjavik Coast']);

    // Geospatial near Kyoto
    const geoRes = await request(app).get(
      '/api/v1/destinations?nearLat=35.0&nearLng=135.7&radiusKm=100'
    );
    expect(geoRes.status).toBe(200);
    expect(geoRes.body.data.items.map((d) => d.slug)).toEqual(['kyoto']);
  });

  it('enforces saved destinations duplicate prevention, draft protection, and customer ownership', async () => {
    const admin = await createAndLogin({
      name: 'Admin User',
      email: 'admin@example.com',
      role: USER_ROLES.ADMIN,
    });
    const customerA = await createAndLogin({
      name: 'Customer A',
      email: 'custa@example.com',
      role: USER_ROLES.CUSTOMER,
    });
    const customerB = await createAndLogin({
      name: 'Customer B',
      email: 'custb@example.com',
      role: USER_ROLES.CUSTOMER,
    });

    const draftRes = await request(app)
      .post('/api/v1/admin/destinations')
      .set('Authorization', `Bearer ${admin.token}`)
      .send(sampleDestinationPayload({ slug: 'kyoto-save-test' }));
    const destId = draftRes.body.data.destination.id;

    // Cannot save unpublished destination
    const saveDraftRes = await request(app)
      .post(`/api/v1/destinations/${destId}/save`)
      .set('Authorization', `Bearer ${customerA.token}`);
    expect(saveDraftRes.status).toBe(404);

    // Publish and save
    await request(app)
      .patch(`/api/v1/admin/destinations/${destId}/publish`)
      .set('Authorization', `Bearer ${admin.token}`);

    const saveOk = await request(app)
      .post(`/api/v1/destinations/${destId}/save`)
      .set('Authorization', `Bearer ${customerA.token}`);
    expect(saveOk.status).toBe(201);

    // Duplicate save rejected
    const dupSave = await request(app)
      .post(`/api/v1/destinations/${destId}/save`)
      .set('Authorization', `Bearer ${customerA.token}`);
    expect(dupSave.status).toBe(409);
    expect(dupSave.body.error.code).toBe('DESTINATION_ALREADY_SAVED');

    // Ownership isolation: Customer B does not see Customer A's saved item and cannot delete it
    const listB = await request(app)
      .get('/api/v1/destinations/saved')
      .set('Authorization', `Bearer ${customerB.token}`);
    expect(listB.status).toBe(200);
    expect(listB.body.data.items).toHaveLength(0);

    const deleteByB = await request(app)
      .delete(`/api/v1/destinations/${destId}/save`)
      .set('Authorization', `Bearer ${customerB.token}`);
    expect(deleteByB.status).toBe(404);

    // Customer A can check saved status, list, and remove
    const statusA = await request(app)
      .get(`/api/v1/destinations/${destId}/saved-status`)
      .set('Authorization', `Bearer ${customerA.token}`);
    expect(statusA.body.data.saved).toBe(true);

    const listA = await request(app)
      .get('/api/v1/destinations/saved')
      .set('Authorization', `Bearer ${customerA.token}`);
    expect(listA.body.data.items).toHaveLength(1);

    const removeA = await request(app)
      .delete(`/api/v1/destinations/${destId}/save`)
      .set('Authorization', `Bearer ${customerA.token}`);
    expect(removeA.status).toBe(200);
  });

  it('sorts budget_asc with valid budgets first, equal budgets deterministically, null/missing budgets last, and preserves pagination', async () => {
    const admin = await createAndLogin({
      name: 'Admin User',
      email: 'admin-budget@example.com',
      role: USER_ROLES.ADMIN,
    });

    const items = [
      sampleDestinationPayload({
        name: 'Null Budget Place',
        slug: 'null-budget-place',
        indicativeBudget: { minPerDay: null, maxPerDay: null, currency: 'USD' },
      }),
      (() => {
        const p = sampleDestinationPayload({
          name: 'Missing Budget Place',
          slug: 'missing-budget-place',
        });
        delete p.indicativeBudget;
        return p;
      })(),
      sampleDestinationPayload({
        name: 'Beta Budget',
        slug: 'beta-budget',
        indicativeBudget: { minPerDay: 80, maxPerDay: 150, currency: 'USD' },
      }),
      sampleDestinationPayload({
        name: 'Alpha Budget',
        slug: 'alpha-budget',
        indicativeBudget: { minPerDay: 80, maxPerDay: 140, currency: 'USD' },
      }),
      sampleDestinationPayload({
        name: 'Cheapest Place',
        slug: 'cheapest-place',
        indicativeBudget: { minPerDay: 35, maxPerDay: 70, currency: 'USD' },
      }),
    ];

    for (const item of items) {
      const res = await request(app)
        .post('/api/v1/admin/destinations')
        .set('Authorization', `Bearer ${admin.token}`)
        .send(item);
      expect(res.status).toBe(201);
      await request(app)
        .patch(`/api/v1/admin/destinations/${res.body.data.destination.id}/publish`)
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
    }

    const p1 = await request(app).get('/api/v1/destinations?sort=budget_asc&page=1&limit=3');
    expect(p1.status).toBe(200);
    expect(p1.body.meta.total).toBe(5);
    expect(p1.body.meta.totalPages).toBe(2);
    expect(p1.body.data.items.map((d) => d.slug)).toEqual([
      'cheapest-place',
      'alpha-budget',
      'beta-budget',
    ]);

    const p2 = await request(app).get('/api/v1/destinations?sort=budget_asc&page=2&limit=3');
    expect(p2.status).toBe(200);
    expect(p2.body.data.items.map((d) => d.slug)).toEqual([
      'missing-budget-place',
      'null-budget-place',
    ]);
  });

  it('calculates saved destinations meta.total from published records without deleting historical saved rows', async () => {
    const admin = await createAndLogin({
      name: 'Admin User',
      email: 'admin-saved@example.com',
      role: USER_ROLES.ADMIN,
    });
    const customer = await createAndLogin({
      name: 'Customer Saved',
      email: 'cust-saved@example.com',
      role: USER_ROLES.CUSTOMER,
    });

    const d1 = await request(app)
      .post('/api/v1/admin/destinations')
      .set('Authorization', `Bearer ${admin.token}`)
      .send(sampleDestinationPayload({ name: 'Published One', slug: 'published-one' }));
    const d2 = await request(app)
      .post('/api/v1/admin/destinations')
      .set('Authorization', `Bearer ${admin.token}`)
      .send(sampleDestinationPayload({ name: 'To Archive Two', slug: 'to-archive-two' }));

    const id1 = d1.body.data.destination.id;
    const id2 = d2.body.data.destination.id;

    await request(app)
      .patch(`/api/v1/admin/destinations/${id1}/publish`)
      .set('Authorization', `Bearer ${admin.token}`);
    await request(app)
      .patch(`/api/v1/admin/destinations/${id2}/publish`)
      .set('Authorization', `Bearer ${admin.token}`);

    await request(app)
      .post(`/api/v1/destinations/${id1}/save`)
      .set('Authorization', `Bearer ${customer.token}`)
      .expect(201);
    await request(app)
      .post(`/api/v1/destinations/${id2}/save`)
      .set('Authorization', `Bearer ${customer.token}`)
      .expect(201);

    // Archive second destination
    await request(app)
      .patch(`/api/v1/admin/destinations/${id2}/archive`)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);

    const savedRes = await request(app)
      .get('/api/v1/destinations/saved?page=1&limit=10')
      .set('Authorization', `Bearer ${customer.token}`);
    expect(savedRes.status).toBe(200);
    expect(savedRes.body.data.items.map((i) => i.destination.slug)).toEqual(['published-one']);
    expect(savedRes.body.meta.total).toBe(1);
    expect(savedRes.body.meta.totalPages).toBe(1);

    // Historical SavedDestination records remain preserved in DB
    const rawCount = await SavedDestination.countDocuments({ userId: customer.user.id });
    expect(rawCount).toBe(2);
  });

  it('validates proximity coordinates as a pair and enforces lat/lng bounds', async () => {
    const onlyLat = await request(app).get('/api/v1/destinations?nearLat=35.0');
    expect(onlyLat.status).toBe(400);
    expect(onlyLat.body.error.code).toBe('VALIDATION_ERROR');

    const onlyLng = await request(app).get('/api/v1/destinations?nearLng=135.7');
    expect(onlyLng.status).toBe(400);
    expect(onlyLng.body.error.code).toBe('VALIDATION_ERROR');

    const badLat = await request(app).get('/api/v1/destinations?nearLat=95&nearLng=135.7');
    expect(badLat.status).toBe(400);
    expect(badLat.body.error.code).toBe('VALIDATION_ERROR');

    const badLng = await request(app).get('/api/v1/destinations?nearLat=35&nearLng=-185');
    expect(badLng.status).toBe(400);
    expect(badLng.body.error.code).toBe('VALIDATION_ERROR');

    const validBoth = await request(app).get('/api/v1/destinations?nearLat=35.0&nearLng=135.7&radiusKm=100');
    expect(validBoth.status).toBe(200);
  });

  it('supports indexed search across Unicode scripts, 1-char/partial/cross-field queries, edge cases, and relevance ranking', async () => {
    const admin = await createAndLogin({
      name: 'Admin Search',
      email: 'admin-search@example.com',
      role: USER_ROLES.ADMIN,
    });

    const fixtures = [
      sampleDestinationPayload({
        name: 'Kyoto',
        slug: 'kyoto-exact',
        country: 'Japan',
        cityLocality: 'Kyoto',
        shortDescription: 'Ancient shrines and gardens.',
        categories: ['CULTURE'],
        knownAttractions: [{ name: 'Fushimi Inari', summary: 'Shrine', category: 'HERITAGE' }],
        featured: false,
      }),
      sampleDestinationPayload({
        name: 'Kyoto Highlands',
        slug: 'kyoto-highlands',
        country: 'Japan',
        cityLocality: 'Miyama',
        shortDescription: 'Rural mountain valley.',
        categories: ['NATURE'],
        featured: true,
      }),
      sampleDestinationPayload({
        name: 'Osaka Bay',
        slug: 'osaka-bay',
        country: 'Japan',
        stateProvince: 'Osaka Prefecture',
        cityLocality: 'Osaka',
        shortDescription: 'Coastal port city with easy day trips to Kyoto temples.',
        categories: ['URBAN'],
        featured: true,
      }),
      sampleDestinationPayload({
        name: 'Zürich',
        slug: 'zurich-ch',
        country: 'Switzerland',
        stateProvince: 'Zurich Canton',
        cityLocality: 'Zürich',
        shortDescription: 'Lakeside alpine hub.',
        categories: ['URBAN'],
      }),
      sampleDestinationPayload({
        name: "Côte d'Azur",
        slug: 'cote-d-azur',
        country: 'France',
        stateProvince: 'Provence-Alpes-Cote dAzur',
        cityLocality: 'Nice',
        shortDescription: 'Mediterranean coastline.',
        categories: ['COASTAL'],
      }),
      sampleDestinationPayload({
        name: 'मनाली',
        slug: 'manali-hi',
        country: 'India',
        stateProvince: 'Himachal Pradesh',
        cityLocality: 'Manali',
        shortDescription: 'Himalayan valley.',
        categories: ['ALPINE'],
      }),
      sampleDestinationPayload({
        name: '京都',
        slug: 'kyoto-ja',
        country: 'Japan',
        stateProvince: 'Kansai',
        cityLocality: '京都',
        shortDescription: 'Traditional capital.',
        categories: ['HERITAGE'],
      }),
      sampleDestinationPayload({
        name: 'がっこう',
        slug: 'gakko-ja',
        country: 'Japan',
        stateProvince: 'Kanto',
        cityLocality: 'Tokyo',
        shortDescription: 'Cultural district.',
        categories: ['CULTURE'],
      }),
      sampleDestinationPayload({
        name: 'Йошкар-Ола',
        slug: 'yoshkar-ola',
        country: 'Russia',
        stateProvince: 'Mari El Republic',
        cityLocality: 'Mari El',
        shortDescription: 'Volga region city.',
        categories: ['HERITAGE'],
      }),
    ];

    for (const item of fixtures) {
      const created = await request(app)
        .post('/api/v1/admin/destinations')
        .set('Authorization', `Bearer ${admin.token}`)
        .send(item);
      expect(created.status).toBe(201);
      await request(app)
        .patch(`/api/v1/admin/destinations/${created.body.data.destination.id}/publish`)
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
    }

    // 1-char name prefix
    const oneChar = await request(app).get('/api/v1/destinations?q=k');
    expect(oneChar.status).toBe(200);
    expect(oneChar.body.data.items.map((d) => d.slug)).toContain('kyoto-exact');

    // Cross-field multi-term
    const crossField = await request(app).get('/api/v1/destinations?q=Kyoto%20Japan');
    expect(crossField.status).toBe(200);
    expect(crossField.body.data.items.map((d) => d.slug)).toEqual(
      expect.arrayContaining(['kyoto-exact', 'kyoto-highlands', 'osaka-bay'])
    );

    // Diacritics & non-Latin integrity
    const zurich = await request(app).get('/api/v1/destinations?q=Zurich');
    expect(zurich.body.data.items.map((d) => d.slug)).toEqual(['zurich-ch']);

    const cote = await request(app).get("/api/v1/destinations?q=Cote%20d'Azur");
    expect(cote.body.data.items.map((d) => d.slug)).toEqual(['cote-d-azur']);

    const hindi = await request(app).get(`/api/v1/destinations?q=${encodeURIComponent('मनाली')}`);
    expect(hindi.body.data.items.map((d) => d.slug)).toEqual(['manali-hi']);

    const jp1 = await request(app).get(`/api/v1/destinations?q=${encodeURIComponent('京都')}`);
    expect(jp1.body.data.items.map((d) => d.slug)).toEqual(['kyoto-ja']);

    const jp2 = await request(app).get(`/api/v1/destinations?q=${encodeURIComponent('がっこう')}`);
    expect(jp2.body.data.items.map((d) => d.slug)).toEqual(['gakko-ja']);

    const cyr = await request(app).get(`/api/v1/destinations?q=${encodeURIComponent('Йошкар-Ола')}`);
    expect(cyr.body.data.items.map((d) => d.slug)).toEqual(['yoshkar-ola']);

    // Edge cases: punctuation-only and stopword-only must NOT dump full catalog
    const punct = await request(app).get('/api/v1/destinations?q=---%20!!!');
    expect(punct.status).toBe(200);
    expect(punct.body.data.items).toHaveLength(0);
    expect(punct.body.meta.total).toBe(0);

    const stopOnly = await request(app).get('/api/v1/destinations?q=the%20in%20and');
    expect(stopOnly.status).toBe(200);
    expect(stopOnly.body.data.items).toHaveLength(0);

    // Relevance sorting: exact name (Kyoto) > prefix (Kyoto Highlands) > description-only (Osaka Bay)
    const rel = await request(app).get('/api/v1/destinations?q=Kyoto%20Kyoto&sort=relevance');
    expect(rel.status).toBe(200);
    expect(rel.body.data.items.map((d) => d.slug)).toEqual([
      'kyoto-exact',
      'kyoto-highlands',
      'osaka-bay',
    ]);
  });

  it('scores complete candidate sets beyond 500 records and supports idempotent backfill verification', async () => {
    const admin = await createAndLogin({
      name: 'Admin Backfill',
      email: 'admin-backfill@example.com',
      role: USER_ROLES.ADMIN,
    });

    const { buildDestinationSearchTokens } = await import(
      '../../src/modules/destinations/destination.search.js'
    );
    const {
      runDestinationSearchTokenBackfill,
      verifySearchTokenCompleteness,
    } = await import('../../src/scripts/backfillDestinationSearchTokens.js');

    // Insert 505 published destinations mentioning "valley" in description, with the 505th named "Valley"
    const bulkDocs = Array.from({ length: 504 }, (_, idx) => {
      const doc = {
        name: `Scenic Place ${idx + 1}`,
        slug: `scenic-place-${idx + 1}`,
        shortDescription: 'Green valley landscape and hiking trails.',
        detailedDescription: 'Detailed guide for scenic valley hiking.',
        country: 'CountryA',
        destinationType: 'REGION',
        categories: ['NATURE'],
        status: DESTINATION_STATUSES.PUBLISHED,
        publishedAt: new Date(Date.now() - idx * 1000),
        createdBy: admin.user._id,
      };
      return { ...doc, searchTokens: buildDestinationSearchTokens(doc) };
    });

    const exactDoc = {
      name: 'Valley',
      slug: 'valley-exact-505',
      shortDescription: 'Famous alpine region.',
      detailedDescription: 'Detailed guide for Valley region.',
      country: 'CountryA',
      destinationType: 'REGION',
      categories: ['NATURE'],
      status: DESTINATION_STATUSES.PUBLISHED,
      publishedAt: new Date(Date.now() - 9999999),
      createdBy: admin.user._id,
    };
    bulkDocs.push({ ...exactDoc, searchTokens: buildDestinationSearchTokens(exactDoc) });
    await Destination.insertMany(bulkDocs);

    // Relevance sort must NOT truncate at 500 and must rank 505th exact match #1
    const relPage1 = await request(app).get(
      '/api/v1/destinations?q=valley&sort=relevance&page=1&limit=10'
    );
    expect(relPage1.status).toBe(200);
    expect(relPage1.body.meta.total).toBe(505);
    expect(relPage1.body.data.items[0].slug).toBe('valley-exact-505');

    // Guard blocks unsynced query-level updates
    await expect(
      Destination.updateOne({ slug: 'valley-exact-505' }, { $set: { name: 'Valley Guarded' } })
    ).rejects.toThrow(/searchTokens/i);

    // Simulate missing & empty searchTokens directly on raw collection for backfill testing
    await Destination.collection.updateOne(
      { slug: 'scenic-place-1' },
      { $unset: { searchTokens: '' } }
    );
    await Destination.collection.updateOne(
      { slug: 'scenic-place-2' },
      { $set: { searchTokens: [] } }
    );

    const beforeCheck = await verifySearchTokenCompleteness();
    expect(beforeCheck.complete).toBe(false);
    expect(beforeCheck.incompleteCount).toBe(2);

    const backfillRes = await runDestinationSearchTokenBackfill({ batchSize: 1 });
    expect(backfillRes.success).toBe(true);
    expect(backfillRes.totalUpdated).toBe(2);
    expect(backfillRes.verification.complete).toBe(true);

    // Idempotent re-run updates 0 rows
    const rerunRes = await runDestinationSearchTokenBackfill({ batchSize: 200 });
    expect(rerunRes.success).toBe(true);
    expect(rerunRes.totalProcessed).toBe(0);
  }, 30000);

  it('supports transitional search fallback during migration, enforces strict write policy, and resolves backfill concurrency races', async () => {
    const admin = await createAndLogin({
      name: 'Admin Policy',
      email: 'admin-policy@example.com',
      role: USER_ROLES.ADMIN,
    });

    const { resetEnvCache: resetEnv } = { resetEnvCache };
    const { runDestinationSearchTokenBackfill } = await import(
      '../../src/scripts/backfillDestinationSearchTokens.js'
    );
    const { buildDestinationSearchTokens } = await import(
      '../../src/modules/destinations/destination.search.js'
    );

    // 1. Transitional search fallback coexistence (migrated + unmigrated + unpublished)
    const migRes = await request(app)
      .post('/api/v1/admin/destinations')
      .set('Authorization', `Bearer ${admin.token}`)
      .send(
        sampleDestinationPayload({
          name: 'Alpine Migrated Peak',
          slug: 'alpine-migrated',
          country: 'Austria',
          stateProvince: 'Tyrol',
          cityLocality: 'Innsbruck',
        })
      );
    await request(app)
      .patch(`/api/v1/admin/destinations/${migRes.body.data.destination.id}/publish`)
      .set('Authorization', `Bearer ${admin.token}`);

    const unmigPub = await request(app)
      .post('/api/v1/admin/destinations')
      .set('Authorization', `Bearer ${admin.token}`)
      .send(
        sampleDestinationPayload({
          name: 'Alpine Unmigrated Ridge',
          slug: 'alpine-unmigrated',
          country: 'Austria',
          stateProvince: 'Tyrol',
          cityLocality: 'Zell',
        })
      );
    await request(app)
      .patch(`/api/v1/admin/destinations/${unmigPub.body.data.destination.id}/publish`)
      .set('Authorization', `Bearer ${admin.token}`);

    const unmigDraft = await request(app)
      .post('/api/v1/admin/destinations')
      .set('Authorization', `Bearer ${admin.token}`)
      .send(
        sampleDestinationPayload({
          name: 'Alpine Draft Hidden',
          slug: 'alpine-draft-hidden',
          country: 'Austria',
        })
      );

    // Simulate unmigrated records (missing & empty searchTokens)
    await Destination.collection.updateOne(
      { slug: 'alpine-unmigrated' },
      { $unset: { searchTokens: '' } }
    );
    await Destination.collection.updateOne(
      { slug: 'alpine-draft-hidden' },
      { $set: { searchTokens: [] } }
    );
    expect(unmigDraft.body.data.destination.status).toBe(DESTINATION_STATUSES.DRAFT);

    // With fallback enabled (default), both migrated & unmigrated published docs appear; draft stays hidden
    process.env.DESTINATION_SEARCH_FALLBACK_ENABLED = 'true';
    resetEnv();

    const coexPage1 = await request(app).get('/api/v1/destinations?q=Alpine&sort=name_asc&page=1&limit=1');
    expect(coexPage1.status).toBe(200);
    expect(coexPage1.body.meta.total).toBe(2);
    expect(coexPage1.body.meta.totalPages).toBe(2);
    expect(coexPage1.body.data.items.map((d) => d.slug)).toEqual(['alpine-migrated']);

    const coexPage2 = await request(app).get('/api/v1/destinations?q=Alpine&sort=name_asc&page=2&limit=1');
    expect(coexPage2.body.data.items.map((d) => d.slug)).toEqual(['alpine-unmigrated']);

    // Punctuation-only & stopword-only must still return 0 results with fallback enabled
    const punctWithFallback = await request(app).get('/api/v1/destinations?q=---%20!!!');
    expect(punctWithFallback.body.data.items).toHaveLength(0);
    const stopWithFallback = await request(app).get('/api/v1/destinations?q=the%20and');
    expect(stopWithFallback.body.data.items).toHaveLength(0);

    // When fallback is disabled before backfill, unmigrated doc is excluded
    process.env.DESTINATION_SEARCH_FALLBACK_ENABLED = 'false';
    resetEnv();
    const withoutFallback = await request(app).get('/api/v1/destinations?q=Alpine');
    expect(withoutFallback.body.data.items.map((d) => d.slug)).toEqual(['alpine-migrated']);
    process.env.DESTINATION_SEARCH_FALLBACK_ENABLED = 'true';
    resetEnv();

    // 2. Strict Write-Path Synchronization Policy
    const targetId = migRes.body.data.destination.id;
    // Stale or arbitrary searchTokens rejected
    await expect(
      Destination.updateOne({ _id: targetId }, { $set: { name: 'Hacked', searchTokens: ['old'] } })
    ).rejects.toThrow(/forbidden/i);
    await expect(
      Destination.findOneAndUpdate(
        { _id: targetId },
        { $set: { country: 'Mars', searchTokens: ['arbitrary'] } }
      )
    ).rejects.toThrow(/forbidden/i);
    await expect(
      Destination.updateOne({ _id: targetId }, { $set: { searchTokens: ['direct'] } })
    ).rejects.toThrow(/forbidden/i);
    // Operators ($unset, $push, $addToSet, $pull, $pullAll) rejected on searchable fields
    await expect(
      Destination.updateMany({ _id: targetId }, { $unset: { shortDescription: '' } })
    ).rejects.toThrow(/forbidden/i);
    await expect(
      Destination.updateOne({ _id: targetId }, { $push: { categories: 'ADVENTURE' } })
    ).rejects.toThrow(/forbidden/i);
    await expect(
      Destination.updateOne({ _id: targetId }, { $addToSet: { categories: 'ALPINE' } })
    ).rejects.toThrow(/forbidden/i);
    await expect(
      Destination.updateOne({ _id: targetId }, { $pull: { categories: 'CULTURE' } })
    ).rejects.toThrow(/forbidden/i);
    await expect(
      Destination.updateOne({ _id: targetId }, { $pullAll: { categories: ['CULTURE'] } })
    ).rejects.toThrow(/forbidden/i);
    // Replacement operations rejected
    await expect(
      Destination.replaceOne({ _id: targetId }, { name: 'Replaced', country: 'Nowhere' })
    ).rejects.toThrow(/forbidden/i);
    await expect(
      Destination.findOneAndReplace({ _id: targetId }, { name: 'Replaced2', country: 'Nowhere' })
    ).rejects.toThrow(/forbidden/i);
    // Application bulkWrite touching searchable fields or searchTokens rejected
    await expect(
      Destination.bulkWrite([
        { updateOne: { filter: { _id: targetId }, update: { $set: { name: 'BulkBypass' } } } },
      ])
    ).rejects.toThrow(/forbidden/i);
    // Non-searchable field update still works cleanly
    const nonSearchable = await Destination.updateOne(
      { _id: targetId },
      { $set: { featured: false } }
    );
    expect(nonSearchable.matchedCount).toBe(1);

    // 3. Deterministic Backfill Concurrent-Update Race Test
    let simulatedRaceOnce = false;
    const raceBackfill = await runDestinationSearchTokenBackfill({
      batchSize: 10,
      onBeforeWriteBatch: async (batch) => {
        const match = batch.find((b) => String(b._id) === String(unmigPub.body.data.destination.id));
        if (match && !simulatedRaceOnce) {
          simulatedRaceOnce = true;
          // Simulate Admin concurrently updating the destination right after cursor read
          await request(app)
            .patch(`/api/v1/admin/destinations/${match._id}`)
            .set('Authorization', `Bearer ${admin.token}`)
            .send({ name: 'Concurrent Sapphire Peak' })
            .expect(200);
        }
      },
    });

    expect(raceBackfill.failures).toEqual([]);
    expect(raceBackfill.success).toBe(true);
    expect(raceBackfill.totalConflicts).toBeGreaterThanOrEqual(1);
    expect(raceBackfill.verification.complete).toBe(true);

    const freshDoc = await Destination.findById(unmigPub.body.data.destination.id)
      .select('+searchTokens name cityLocality stateProvince country categories knownAttractions shortDescription')
      .lean();
    expect(freshDoc.name).toBe('Concurrent Sapphire Peak');
    expect(freshDoc.searchTokens).toEqual(buildDestinationSearchTokens(freshDoc));
    expect(freshDoc.searchTokens).toContain('sapphire');
  }, 30000);
});
