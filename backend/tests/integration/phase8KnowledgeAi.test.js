import argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { resetEnvCache } from '../../src/config/env.js';
import { AIKnowledgeChunk, KNOWLEDGE_SOURCE_TYPES } from '../../src/modules/ai/ai.knowledgeChunk.model.js';
import {
  invalidateKnowledgeRetrievalCache,
  retrieveKnowledgeChunks,
} from '../../src/modules/ai/ai.retrieval.service.js';
import { executeRegisteredToolCall } from '../../src/modules/ai/ai.tool.executor.js';
import { clearWeatherCache } from '../../src/modules/ai/providers/weather.provider.js';
import { Destination, DESTINATION_STATUSES } from '../../src/modules/destinations/destination.model.js';
import { invalidateAllRecommendationCaches } from '../../src/modules/recommendations/recommendation.service.js';
import { Attraction } from '../../src/modules/travelData/models/attraction.model.js';
import { DestinationBudget } from '../../src/modules/travelData/models/destinationBudget.model.js';
import { KNOWLEDGE_PUBLICATION_STATUSES } from '../../src/modules/travelData/models/provenance.schema.js';
import { SampleItinerary } from '../../src/modules/travelData/models/sampleItinerary.model.js';
import { TravelGuide } from '../../src/modules/travelData/models/travelGuide.model.js';
import { runTravelDataSeed } from '../../src/modules/travelData/seed/seedTravelData.js';
import { Trip, TRIP_MEMBER_ROLES } from '../../src/modules/trips/trip.model.js';
import { USER_ROLES, User } from '../../src/modules/users/user.model.js';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from '../helpers/testDb.js';

let app;

function setPhase8Env(overrides = {}) {
  process.env.AI_PROVIDER = 'mock';
  process.env.AI_MODEL = 'mock-deterministic-copilot';
  process.env.AI_API_KEY = '';
  process.env.WEATHER_PROVIDER_MODE = 'mock';
  process.env.CURRENCY_EXCHANGE_RATES_JSON = '';
  for (const [k, v] of Object.entries(overrides)) {
    process.env[k] = v;
  }
  resetEnvCache();
}

async function createVerifiedUser({ email, name, role = USER_ROLES.CUSTOMER }) {
  const password = 'Password123!';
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
  const loginRes = await request(app).post('/api/v1/auth/login').send({ email, password });
  expect(loginRes.status).toBe(200);
  return {
    user: { id: String(user._id), _id: user._id, role: user.role, name: user.name },
    token: loginRes.body.data.accessToken,
  };
}

describe('Phase 8: Travel Knowledge, Currency-Aware Recommendations & AI Copilot Integration', () => {
  beforeAll(async () => {
    setPhase8Env();
    await startTestDatabase();
    app = createApp({
      rateLimiters: { loginMax: 200, registerMax: 200, verificationMax: 200 },
    });
  }, 60000);

  afterAll(async () => {
    delete process.env.CURRENCY_EXCHANGE_RATES_JSON;
    resetEnvCache();
    await stopTestDatabase();
  });

  beforeEach(async () => {
    setPhase8Env();
    invalidateKnowledgeRetrievalCache();
    invalidateAllRecommendationCaches();
    clearWeatherCache();
    await clearTestDatabase();
  });

  it('indexes all 6 travel knowledge collections into RAG and serves grounded multi-tool Copilot responses', async () => {
    const admin = await createVerifiedUser({
      email: 'p8-admin@wanderwise.test',
      name: 'Admin Knowledge',
      role: USER_ROLES.ADMIN,
    });
    const traveler = await createVerifiedUser({
      email: 'p8-traveler@wanderwise.test',
      name: 'Asha Traveler',
      role: USER_ROLES.CUSTOMER,
    });

    await runTravelDataSeed({ adminId: admin.user._id, publish: true });

    const counts = await Promise.all([
      AIKnowledgeChunk.countDocuments({ sourceType: KNOWLEDGE_SOURCE_TYPES.DESTINATION_GUIDE }),
      AIKnowledgeChunk.countDocuments({ sourceType: KNOWLEDGE_SOURCE_TYPES.ATTRACTION }),
      AIKnowledgeChunk.countDocuments({ sourceType: KNOWLEDGE_SOURCE_TYPES.ACTIVITY }),
      AIKnowledgeChunk.countDocuments({ sourceType: KNOWLEDGE_SOURCE_TYPES.TRAVEL_GUIDE }),
      AIKnowledgeChunk.countDocuments({ sourceType: KNOWLEDGE_SOURCE_TYPES.DESTINATION_BUDGET }),
      AIKnowledgeChunk.countDocuments({ sourceType: KNOWLEDGE_SOURCE_TYPES.SAMPLE_ITINERARY }),
    ]);
    for (const c of counts) {
      expect(c).toBeGreaterThan(0);
    }

    const ragGuide = await retrieveKnowledgeChunks({
      query: 'Leh Ladakh high altitude acclimatization road safety',
      limit: 4,
    });
    expect(ragGuide.insufficientEvidence).toBe(false);
    expect(ragGuide.chunks.some((c) => c.sourceType === KNOWLEDGE_SOURCE_TYPES.TRAVEL_GUIDE)).toBe(true);

    const convRes = await request(app)
      .post('/api/v1/ai/conversations')
      .set('Authorization', `Bearer ${traveler.token}`)
      .send({ title: 'India Knowledge Copilot' });
    expect(convRes.status).toBe(201);
    const convId = convRes.body.data.id;

    // 1. Jaipur attractions + 3-day sample itinerary
    const jaipurTurn = await request(app)
      .post(`/api/v1/ai/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${traveler.token}`)
      .send({ content: 'Show attractions and 3-day sample itinerary for Jaipur' });
    expect(jaipurTurn.status).toBe(201);
    const jaipurMsg = jaipurTurn.body.data.assistantMessage;
    expect(jaipurMsg.content).toContain('Amber Fort');
    expect(jaipurMsg.content).toContain('3-Day Jaipur Heritage & Craft Circuit');
    expect(jaipurMsg.toolCalls.some((tc) => tc.toolName === 'listDestinationAttractions' && tc.status === 'SUCCESS')).toBe(true);
    expect(jaipurMsg.toolCalls.some((tc) => tc.toolName === 'listDestinationSampleItineraries' && tc.status === 'SUCCESS')).toBe(true);
    expect(jaipurMsg.structuredBlocks.some((b) => b.type === 'attractionCards')).toBe(true);
    expect(jaipurMsg.structuredBlocks.some((b) => b.type === 'sampleItineraryCards')).toBe(true);

    // 2. Munnar daily budget estimate (explicitly marked as estimate, not live quote)
    const budgetTurn = await request(app)
      .post(`/api/v1/ai/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${traveler.token}`)
      .send({ content: 'What are the daily budget estimates for Munnar?' });
    expect(budgetTurn.status).toBe(201);
    const budgetMsg = budgetTurn.body.data.assistantMessage;
    expect(budgetMsg.content).toContain('isEstimate=true');
    expect(budgetMsg.content).toContain('INR');
    expect(budgetMsg.content).toContain('4600');
    const budgetBlock = budgetMsg.structuredBlocks.find((b) => b.type === 'destinationBudgetCards');
    expect(budgetBlock).toBeDefined();
    expect(budgetBlock.isEstimate).toBe(true);

    // 3. Leh-Ladakh safety & acclimatization guide
    const guideTurn = await request(app)
      .post(`/api/v1/ai/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${traveler.token}`)
      .send({ content: 'Share high-altitude safety guide for Leh' });
    expect(guideTurn.status).toBe(201);
    const guideMsg = guideTurn.body.data.assistantMessage;
    expect(guideMsg.toolCalls.some((tc) => tc.toolName === 'listDestinationGuides' && tc.status === 'SUCCESS')).toBe(true);
    expect(guideMsg.structuredBlocks.some((b) => b.type === 'guideCards')).toBe(true);

    // 4. Unknown / unverified location -> honest refusal / no fabricated attractions
    const missingTurn = await request(app)
      .post(`/api/v1/ai/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${traveler.token}`)
      .send({ content: 'Tell me verified attractions in AtlantisCity' });
    expect(missingTurn.status).toBe(201);
    expect(missingTurn.body.data.assistantMessage.content.toLowerCase()).toMatch(
      /no verified published|could not find any verified published/
    );
    expect(
      missingTurn.body.data.assistantMessage.structuredBlocks.some((b) => b.type === 'attractionCards')
    ).toBe(false);
  });

  it('normalizes currencies accurately in recommendations and discloses when conversion rates are unavailable', async () => {
    const admin = await createVerifiedUser({
      email: 'p8-rec-admin@wanderwise.test',
      name: 'Rec Admin',
      role: USER_ROLES.ADMIN,
    });
    const traveler = await createVerifiedUser({
      email: 'p8-rec-user@wanderwise.test',
      name: 'Budget Traveler',
      role: USER_ROLES.CUSTOMER,
    });

    await runTravelDataSeed({ adminId: admin.user._id, publish: true });

    // Expensive Swiss Alps USD destination to verify hard currency-normalized filtering
    await Destination.create({
      createdBy: admin.user._id,
      updatedBy: admin.user._id,
      name: 'Zermatt High Alpine',
      slug: 'zermatt-high-alpine',
      shortDescription: 'Luxury alpine rail and high-altitude mountain resort.',
      detailedDescription: 'Luxury Swiss mountain resort with high daily costs.',
      country: 'Switzerland',
      countryCode: 'CH',
      destinationType: 'MOUNTAIN',
      categories: ['ALPINE', 'ADVENTURE'],
      activityTags: ['trekking'],
      budgetLevel: 'LUXURY',
      indicativeBudget: { minPerDay: 280, maxPerDay: 450, currency: 'USD', isEstimate: true },
      status: DESTINATION_STATUSES.PUBLISHED,
    });

    // Save preference in USD ($90/day max): Indian INR destinations (up to 7500 INR ≈ $88.24 USD) MUST pass, Zermatt ($280 USD) MUST filter out
    await request(app)
      .put('/api/v1/users/me/travel-preferences')
      .set('Authorization', `Bearer ${traveler.token}`)
      .send({
        preferredCategories: ['HERITAGE', 'ALPINE'],
        preferredBudget: { maxPerDay: 90, currency: 'USD' },
      })
      .expect(200);

    const recRes = await request(app)
      .get('/api/v1/recommendations/destinations?limit=25')
      .set('Authorization', `Bearer ${traveler.token}`);
    expect(recRes.status).toBe(200);
    const slugs = recRes.body.data.items.map((i) => i.destination.slug);
    expect(slugs).toContain('jaipur-rajasthan');
    expect(slugs).not.toContain('zermatt-high-alpine');

    const jaipurRec = recRes.body.data.items.find((i) => i.destination.slug === 'jaipur-rajasthan');
    expect(jaipurRec.budgetComparisonStatus).toBe('CONVERTED');
    expect(jaipurRec.destination.attractionCount).toBeGreaterThanOrEqual(2);
    expect(jaipurRec.destination.verifiedBudget?.currency).toBe('INR');
    expect(jaipurRec.destination.sampleItineraryDurations).toContain(3);

    // Filter by activityTag=trekking + budgetLevel=BUDGET
    const activityRes = await request(app)
      .get('/api/v1/recommendations/destinations?activityTag=trekking&budgetLevel=BUDGET&limit=10')
      .set('Authorization', `Bearer ${traveler.token}`);
    expect(activityRes.status).toBe(200);
    for (const item of activityRes.body.data.items) {
      expect(item.destination.budgetLevel).toBe('BUDGET');
    }

    // Disable exchange rates to simulate unavailable conversion -> MUST NOT raw-compare INR 2500 > USD 80
    setPhase8Env({ CURRENCY_EXCHANGE_RATES_JSON: 'DISABLED' });
    invalidateAllRecommendationCaches();

    const noRateRes = await request(app)
      .get('/api/v1/recommendations/destinations?limit=15')
      .set('Authorization', `Bearer ${traveler.token}`);
    expect(noRateRes.status).toBe(200);
    const jaipurNoRate = noRateRes.body.data.items.find((i) => i.destination.slug === 'jaipur-rajasthan');
    expect(jaipurNoRate).toBeDefined();
    expect(jaipurNoRate.budgetComparisonStatus).toBe('EXCHANGE_RATE_UNAVAILABLE');
    expect(jaipurNoRate.reasons.some((r) => /exchange rate unavailable/i.test(r))).toBe(true);
  });

  it('excludes draft, rejected, and archived knowledge from RAG/tools/recommendations and prunes on moderation updates', async () => {
    const admin = await createVerifiedUser({
      email: 'p8-sec-admin@wanderwise.test',
      name: 'Security Admin',
      role: USER_ROLES.ADMIN,
    });
    const traveler = await createVerifiedUser({
      email: 'p8-sec-user@wanderwise.test',
      name: 'Traveler One',
      role: USER_ROLES.CUSTOMER,
    });
    const otherUser = await createVerifiedUser({
      email: 'p8-sec-other@wanderwise.test',
      name: 'Other Traveler',
      role: USER_ROLES.CUSTOMER,
    });

    const pubDest = await Destination.create({
      createdBy: admin.user._id,
      updatedBy: admin.user._id,
      name: 'Mysuru Heritage',
      slug: 'mysuru-heritage',
      shortDescription: 'Royal palaces, gardens, and heritage craft quarters in Karnataka.',
      detailedDescription: 'Mysuru offers heritage architecture, Chamundi Hill, and silk crafts.',
      country: 'India',
      countryCode: 'IN',
      stateProvince: 'Karnataka',
      destinationType: 'CITY',
      categories: ['HERITAGE', 'CULTURE'],
      activityTags: ['heritage-exploration'],
      budgetLevel: 'MODERATE',
      status: DESTINATION_STATUSES.PUBLISHED,
    });

    const draftDest = await Destination.create({
      createdBy: admin.user._id,
      updatedBy: admin.user._id,
      name: 'Hidden Draft Cove',
      slug: 'hidden-draft-cove',
      shortDescription: 'Confidential unpublished cove destination under editorial review.',
      detailedDescription: 'Draft destination record that must remain strictly hidden from public AI tools.',
      country: 'India',
      destinationType: 'COASTAL',
      categories: ['COASTAL'],
      status: DESTINATION_STATUSES.DRAFT,
    });

    const pubAttr = await Attraction.create({
      destinationId: pubDest._id,
      name: 'Mysuru Palace Pavilion',
      slug: 'mysuru-palace-pavilion',
      shortDescription: 'Indo-Saracenic heritage palace complex in central Mysuru.',
      description: 'Illuminated heritage palace featuring stained glass halls and royal courtyard.',
      category: 'HISTORICAL',
      activityTags: ['heritage-exploration'],
      publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
      sourceMetadata: {
        sourceType: 'CURATED',
        verificationStatus: 'VERIFIED',
        verificationNotes: 'INTERNAL_SECRET_EDITORIAL_NOTE_DO_NOT_LEAK',
      },
      createdBy: admin.user._id,
      updatedBy: admin.user._id,
    });

    await Attraction.create({
      destinationId: pubDest._id,
      name: 'Rejected Secret Annex',
      slug: 'rejected-secret-annex',
      shortDescription: 'Rejected attraction that must never appear in AI search or tools.',
      description: 'Rejected attraction body.',
      category: 'HISTORICAL',
      publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.REJECTED,
      rejectionReason: 'PRIVATE_REJECTION_REASON_NO_LEAK',
      createdBy: admin.user._id,
      updatedBy: admin.user._id,
    });

    await DestinationBudget.create({
      destinationId: pubDest._id,
      currency: 'INR',
      budgetLevel: 'MODERATE',
      accommodationEstimate: 2200,
      foodEstimate: 800,
      localTransportEstimate: 600,
      activitiesEstimate: 400,
      dailyTotalEstimate: 4000,
      publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
      isEstimate: true,
    });

    await TravelGuide.create({
      destinationId: pubDest._id,
      title: 'Mysuru Visitor Etiquette Draft',
      slug: 'mysuru-visitor-etiquette-draft',
      category: 'BEFORE_YOU_TRAVEL',
      content: 'Unpublished draft guide content that should never appear publicly.',
      publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.DRAFT,
    });

    await SampleItinerary.create({
      destinationId: draftDest._id,
      title: 'Draft Cove 2-Day Plan',
      slug: 'draft-cove-2-day-plan',
      description: 'Itinerary attached to unpublished destination.',
      durationDays: 2,
      durationNights: 1,
      publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
    });

    // Verify published attraction appears initially & private notes NEVER leak
    const convRes = await request(app)
      .post('/api/v1/ai/conversations')
      .set('Authorization', `Bearer ${traveler.token}`)
      .send({ title: 'Moderation Test' });
    const convId = convRes.body.data.id;

    const attrToolRes = await executeRegisteredToolCall({
      toolName: 'listDestinationAttractions',
      rawArguments: { slug: 'mysuru-heritage' },
      user: traveler.user,
      conversationId: convId,
    });
    expect(attrToolRes.ok).toBe(true);
    expect(attrToolRes.result.items.map((a) => a.slug)).toEqual(['mysuru-palace-pavilion']);
    expect(JSON.stringify(attrToolRes)).not.toContain('INTERNAL_SECRET_EDITORIAL_NOTE_DO_NOT_LEAK');
    expect(JSON.stringify(attrToolRes)).not.toContain('PRIVATE_REJECTION_REASON_NO_LEAK');

    // Draft destination & orphaned itinerary must be rejected by tools and RAG
    const draftAttrToolRes = await executeRegisteredToolCall({
      toolName: 'listDestinationSampleItineraries',
      rawArguments: { slug: 'hidden-draft-cove' },
      user: traveler.user,
      conversationId: convId,
    });
    expect(draftAttrToolRes.ok).toBe(false);

    const ragDraft = await retrieveKnowledgeChunks({ query: 'Confidential unpublished cove', limit: 5 });
    expect(ragDraft.chunks.some((c) => c.title.includes('Hidden Draft Cove'))).toBe(false);

    // Ensure published attraction IS in RAG before archive
    const ragBefore = await retrieveKnowledgeChunks({ query: 'Mysuru Palace Pavilion', limit: 5 });
    expect(ragBefore.chunks.some((c) => c.documentId === `attr_${pubAttr._id}`)).toBe(true);

    // Admin archives the published attraction -> RAG chunks & cache must invalidate immediately
    const archAttrRes = await request(app)
      .patch(`/api/v1/admin/travel-data/attractions/${pubAttr._id}/archive`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(archAttrRes.status).toBe(200);

    expect(await AIKnowledgeChunk.countDocuments({ documentId: `attr_${pubAttr._id}` })).toBe(0);
    const ragAfterAttrArch = await retrieveKnowledgeChunks({ query: 'Mysuru Palace Pavilion', limit: 5 });
    expect(ragAfterAttrArch.chunks.some((c) => c.documentId === `attr_${pubAttr._id}`)).toBe(false);

    // Admin archives parent destination -> destination + remaining child chunks removed & excluded from recommendations
    const archDestRes = await request(app)
      .patch(`/api/v1/admin/destinations/${pubDest._id}/archive`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(archDestRes.status).toBe(200);

    expect(await AIKnowledgeChunk.countDocuments({ destinationId: pubDest._id })).toBe(0);
    const recAfterArch = await request(app).get('/api/v1/recommendations/destinations');
    expect(recAfterArch.body.data.items.some((i) => i.destination.slug === 'mysuru-heritage')).toBe(false);

    // Verify cross-user private trip IDOR boundary and confirmation-required write safety remain strict
    const otherTrip = await Trip.create({
      tripCode: 'TRP-P8SEC1',
      ownerId: otherUser.user._id,
      title: 'Private Other User Trip',
      startDate: new Date('2027-10-01'),
      endDate: new Date('2027-10-03'),
      members: [{ userId: otherUser.user._id, role: TRIP_MEMBER_ROLES.OWNER }],
    });
    const idorAttempt = await executeRegisteredToolCall({
      toolName: 'getTripDetails',
      rawArguments: { tripId: String(otherTrip._id) },
      user: traveler.user,
      conversationId: convId,
    });
    expect(idorAttempt.ok).toBe(false);

    const writeRes = await executeRegisteredToolCall({
      toolName: 'createTrip',
      rawArguments: { title: 'Phase 8 Confirmed Trip', startDate: '2027-11-01', endDate: '2027-11-04' },
      user: traveler.user,
      conversationId: convId,
    });
    expect(writeRes.status).toBe('PENDING_CONFIRMATION');
    expect(await Trip.countDocuments({ title: 'Phase 8 Confirmed Trip' })).toBe(0);
  });
});
