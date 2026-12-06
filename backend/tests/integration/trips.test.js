import argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { Destination, DESTINATION_STATUSES } from '../../src/modules/destinations/destination.model.js';
import {
  LISTING_STATUSES,
  MarketplaceListing,
} from '../../src/modules/marketplace/marketplaceListing.model.js';
import { Notification, NOTIFICATION_TYPES } from '../../src/modules/notifications/notification.model.js';
import { SellerProfile } from '../../src/modules/sellers/sellerProfile.model.js';
import { ItineraryActivity } from '../../src/modules/trips/itineraryActivity.model.js';
import { TripInvitation } from '../../src/modules/trips/tripInvitation.model.js';
import {
  SELLER_APPLICATION_STATUSES,
  USER_ROLES,
  User,
} from '../../src/modules/users/user.model.js';
import {
  clearTestDatabase,
  startTestDatabase,
  stopTestDatabase,
} from '../helpers/testDb.js';

describe('Phase 4: Trip Planning, Itinerary Engine, Collaboration, Budget & Notifications', () => {
  let app;

  beforeAll(async () => {
    await startTestDatabase();
    app = createApp({
      rateLimiters: { loginMax: 200, registerMax: 200, verificationMax: 200 },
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
    role = USER_ROLES.CUSTOMER,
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
    const loginRes = await request(app).post('/api/v1/auth/login').send({ email, password });
    return { user, token: loginRes.body.data.accessToken };
  }

  async function seedDestinationAndListing(adminUser, sellerUser) {
    const publishedDest = await Destination.create({
      name: 'Kyoto',
      slug: 'kyoto-japan',
      shortDescription: 'Historic temples and cedar trails in Kyoto.',
      detailedDescription:
        'Kyoto blends centuries-old wooden shrines, bamboo groves, and regional kaiseki traditions.',
      country: 'Japan',
      stateProvince: 'Kyoto Prefecture',
      cityLocality: 'Kyoto',
      continent: 'Asia',
      destinationType: 'CITY',
      categories: ['CULTURE', 'HERITAGE'],
      coordinates: { latitude: 35.0116, longitude: 135.7681 },
      status: DESTINATION_STATUSES.PUBLISHED,
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
      publishedAt: new Date(),
    });

    const draftDest = await Destination.create({
      name: 'Hidden Draft Cove',
      slug: 'hidden-draft-cove',
      shortDescription: 'Draft destination that should never be selectable.',
      detailedDescription: 'Draft destination details for negative testing.',
      country: 'Japan',
      continent: 'Asia',
      destinationType: 'COASTAL',
      status: DESTINATION_STATUSES.DRAFT,
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    const sellerProfile = await SellerProfile.create({
      userId: sellerUser._id,
      businessName: 'Kyoto Heritage Walks',
      businessDescription: 'Licensed cultural guides in Kyoto.',
      businessType: 'TOUR_OPERATOR',
      contactEmail: sellerUser.email,
      contactPhone: '+81-75-000-0000',
      businessAddress: '123 Gion',
      country: 'Japan',
      city: 'Kyoto',
      verificationStatus: 'VERIFIED',
    });

    const publishedListing = await MarketplaceListing.create({
      sellerId: sellerUser._id,
      sellerProfileId: sellerProfile._id,
      title: 'Fushimi Dawn Shrine Walk',
      slug: 'fushimi-dawn-shrine-walk',
      shortDescription: 'Guided early-morning cultural walk through Fushimi trails.',
      detailedDescription:
        'Explore historic cedar paths and regional tea traditions with a licensed Kyoto guide.',
      category: 'GUIDED_TOURS',
      serviceLocation: {
        country: 'Japan',
        city: 'Kyoto',
        meetingPoint: 'JR Inari Station',
      },
      destinationId: publishedDest._id,
      pricing: {
        amount: 120,
        currency: 'USD',
        unit: 'PER_PERSON',
        pricingType: 'FIXED',
      },
      status: LISTING_STATUSES.PUBLISHED,
      publishedAt: new Date(),
    });

    const draftListing = await MarketplaceListing.create({
      sellerId: sellerUser._id,
      sellerProfileId: sellerProfile._id,
      title: 'Unpublished Draft Tour',
      slug: 'unpublished-draft-tour',
      shortDescription: 'Unpublished draft tour for negative tests.',
      detailedDescription: 'This listing is still a draft and must not be added to trips.',
      category: 'GUIDED_TOURS',
      serviceLocation: { country: 'Japan', city: 'Kyoto' },
      pricing: { amount: 90, currency: 'USD', unit: 'PER_PERSON', pricingType: 'ESTIMATED' },
      status: LISTING_STATUSES.DRAFT,
    });

    return { publishedDest, draftDest, publishedListing, draftListing };
  }

  it('creates trips, validates dates/currency/travelers, auto-generates days, preserves out-of-range activities, and supports archive/restore/delete', async () => {
    const owner = await createAndLogin({ name: 'Alice', email: 'alice@trips.test' });
    const outsider = await createAndLogin({ name: 'Bob', email: 'bob@trips.test' });
    const seller = await createAndLogin({
      name: 'Seller',
      email: 'seller@trips.test',
      role: USER_ROLES.SELLER,
      sellerApplicationStatus: SELLER_APPLICATION_STATUSES.VERIFIED,
    });

    // Non-customer cannot access /api/v1/trips
    const sellerBlocked = await request(app)
      .get('/api/v1/trips')
      .set('Authorization', `Bearer ${seller.token}`);
    expect(sellerBlocked.status).toBe(403);

    // Invalid date range (end before start)
    const badDates = await request(app)
      .post('/api/v1/trips')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Bad Date Trip',
        startDate: '2026-12-13',
        endDate: '2026-12-10',
      });
    expect(badDates.status).toBe(400);

    // Invalid currency & traveler count
    const badCurrency = await request(app)
      .post('/api/v1/trips')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Bad Currency Trip',
        startDate: '2026-12-10',
        endDate: '2026-12-12',
        travelerCount: 0,
        budget: { estimatedTotal: 1000, currency: 'XYZ' },
      });
    expect(badCurrency.status).toBe(400);

    // Save incomplete trip as DRAFT without dates
    const draftRes = await request(app)
      .post('/api/v1/trips')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Spring Idea',
        status: 'DRAFT',
      });
    if (draftRes.status !== 201) {
      throw new Error(`draftRes failed (${draftRes.status}): ${JSON.stringify(draftRes.body)}`);
    }
    expect(draftRes.status).toBe(201);
    expect(draftRes.body.data.trip.status).toBe('DRAFT');

    // Create 4-day trip Dec 10 - Dec 13
    const createRes = await request(app)
      .post('/api/v1/trips')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Kyoto Winter Escape',
        description: 'Four days in Kyoto.',
        originLocation: { city: 'San Francisco', country: 'USA', label: 'San Francisco, USA' },
        startDate: '2026-12-10',
        endDate: '2026-12-13',
        travelerCount: 2,
        budget: { estimatedTotal: 1000, currency: 'USD' },
      });
    expect(createRes.status).toBe(201);
    const tripId = createRes.body.data.trip.id;
    expect(createRes.body.data.trip.durationDays).toBe(4);

    // Verify 4 days auto-generated
    const itinRes = await request(app)
      .get(`/api/v1/trips/${tripId}/itinerary`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(itinRes.status).toBe(200);
    expect(itinRes.body.data.days).toHaveLength(4);
    expect(itinRes.body.data.days[0].dayNumber).toBe(1);
    expect(itinRes.body.data.days[3].dayNumber).toBe(4);

    // Cross-user isolation: outsider cannot view or list owner's private trip
    const outsiderList = await request(app)
      .get('/api/v1/trips')
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(outsiderList.body.data.items).toHaveLength(0);

    const outsiderGet = await request(app)
      .get(`/api/v1/trips/${tripId}`)
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(outsiderGet.status).toBe(403);

    // Add activity on Day 4 (Dec 13)
    const day4Id = itinRes.body.data.days[3].id;
    const actDay4 = await request(app)
      .post(`/api/v1/trips/${tripId}/itinerary/activities`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        dayId: day4Id,
        title: 'Departure Ramen',
        activityType: 'RESTAURANT',
        estimatedCost: 40,
        currency: 'USD',
      });
    expect(actDay4.status).toBe(201);

    // Shrink trip dates to Dec 10 - Dec 11; Day 4 activity must be preserved as out-of-range
    const shrinkRes = await request(app)
      .patch(`/api/v1/trips/${tripId}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        startDate: '2026-12-10',
        endDate: '2026-12-11',
      });
    expect(shrinkRes.status).toBe(200);
    expect(shrinkRes.body.data.reconciliation.outOfRangeActivitiesCount).toBe(1);

    const shrunkItin = await request(app)
      .get(`/api/v1/trips/${tripId}/itinerary`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(shrunkItin.body.data.days).toHaveLength(2);
    expect(shrunkItin.body.data.unscheduledOutOfRange).toHaveLength(1);
    expect(shrunkItin.body.data.unscheduledOutOfRange[0].title).toBe('Departure Ramen');

    // Archive & restore
    const archRes = await request(app)
      .post(`/api/v1/trips/${tripId}/archive`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(archRes.status).toBe(200);
    expect(archRes.body.data.trip.status).toBe('ARCHIVED');

    // Mutations on archived trip blocked
    const blockedEdit = await request(app)
      .post(`/api/v1/trips/${tripId}/itinerary/activities`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ dayId: shrunkItin.body.data.days[0].id, title: 'Blocked' });
    expect(blockedEdit.status).toBe(400);

    const restoreRes = await request(app)
      .post(`/api/v1/trips/${tripId}/restore`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.data.trip.status).toBe('PLANNING');

    // Permanent delete by owner
    const delRes = await request(app)
      .delete(`/api/v1/trips/${tripId}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(delRes.status).toBe(200);
  });

  it('supports itinerary activities, destination/listing integration, reordering, day moves, conflict detection, and mixed-currency budget calculation', async () => {
    const owner = await createAndLogin({ name: 'Clara', email: 'clara@trips.test' });
    const admin = await createAndLogin({
      name: 'Admin',
      email: 'admin@trips.test',
      role: USER_ROLES.ADMIN,
    });
    const seller = await createAndLogin({
      name: 'Seller',
      email: 'seller2@trips.test',
      role: USER_ROLES.SELLER,
      sellerApplicationStatus: SELLER_APPLICATION_STATUSES.VERIFIED,
    });

    const { publishedDest, draftDest, publishedListing, draftListing } =
      await seedDestinationAndListing(admin.user, seller.user);

    const tripRes = await request(app)
      .post('/api/v1/trips')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Japan Culture Trip',
        startDate: '2026-11-01',
        endDate: '2026-11-03',
        budget: { estimatedTotal: 500, currency: 'USD' },
      });
    const tripId = tripRes.body.data.trip.id;

    const itinRes = await request(app)
      .get(`/api/v1/trips/${tripId}/itinerary`)
      .set('Authorization', `Bearer ${owner.token}`);
    const [day1, day2] = itinRes.body.data.days;

    // Reject unpublished destination & unpublished listing
    const badDest = await request(app)
      .post(`/api/v1/trips/${tripId}/itinerary/activities`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        dayId: day1.id,
        title: 'Draft Dest',
        activityType: 'DESTINATION',
        destinationId: draftDest._id,
      });
    expect(badDest.status).toBe(400);

    const badListing = await request(app)
      .post(`/api/v1/trips/${tripId}/itinerary/activities`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        dayId: day1.id,
        title: 'Draft Listing',
        activityType: 'GUIDED_TOUR',
        listingId: draftListing._id,
      });
    expect(badListing.status).toBe(400);

    // Add published destination to Day 1
    const destAct = await request(app)
      .post(`/api/v1/trips/${tripId}/itinerary/activities`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        dayId: day1.id,
        title: 'Explore Kyoto',
        activityType: 'DESTINATION',
        destinationId: publishedDest._id,
        startTime: '09:00',
        endTime: '11:00',
        estimatedCost: 50,
        currency: 'USD',
      });
    expect(destAct.status).toBe(201);
    expect(destAct.body.data.activity.sourceSnapshot.sourceType).toBe('DESTINATION');

    // Add published listing to Day 1 with overlapping time (10:00 - 12:00) -> conflict warning!
    const listingAct = await request(app)
      .post(`/api/v1/trips/${tripId}/itinerary/activities`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        dayId: day1.id,
        title: publishedListing.title,
        activityType: 'GUIDED_TOUR',
        listingId: publishedListing._id,
        startTime: '10:00',
        endTime: '12:00',
        estimatedCost: 120,
        currency: 'USD',
      });
    expect(listingAct.status).toBe(201);
    expect(listingAct.body.data.conflicts).toHaveLength(1);
    expect(listingAct.body.data.warnings[0]).toContain('Time conflict detected');
    expect(listingAct.body.data.activity.sourceSnapshot.disclaimer).toContain(
      'not a confirmed booking'
    );

    // Add flexible activity without times & in JPY currency
    const flexAct = await request(app)
      .post(`/api/v1/trips/${tripId}/itinerary/activities`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        dayId: day1.id,
        title: 'Evening Nishiki Market',
        activityType: 'RESTAURANT',
        estimatedCost: 4500,
        currency: 'JPY',
      });
    expect(flexAct.status).toBe(201);
    expect(flexAct.body.data.activity.startTime).toBeNull();

    // Reorder Day 1 activities
    const reorderRes = await request(app)
      .post(`/api/v1/trips/${tripId}/itinerary/days/${day1.id}/reorder`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        orderedActivityIds: [
          flexAct.body.data.activity.id,
          listingAct.body.data.activity.id,
          destAct.body.data.activity.id,
        ],
      });
    expect(reorderRes.status).toBe(200);
    expect(reorderRes.body.data.activities[0].id).toBe(flexAct.body.data.activity.id);

    // Move activity to Day 2
    const moveRes = await request(app)
      .post(`/api/v1/trips/${tripId}/itinerary/activities/${flexAct.body.data.activity.id}/move`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ targetDayId: day2.id });
    expect(moveRes.status).toBe(200);
    expect(moveRes.body.data.activity.dayId).toBe(day2.id);

    // Budget calculation: USD activities = 50 + 120 = 170; JPY = 4500 kept separate!
    const budgetRes = await request(app)
      .get(`/api/v1/trips/${tripId}/budget`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(budgetRes.status).toBe(200);
    expect(budgetRes.body.data.budgetSummary.totalEstimatedActivityCost).toBe(170);
    expect(budgetRes.body.data.budgetSummary.remainingEstimatedBudget).toBe(330);
    expect(budgetRes.body.data.budgetSummary.utilizationPercent).toBe(34);
    expect(budgetRes.body.data.budgetSummary.hasMixedCurrencies).toBe(true);
    expect(budgetRes.body.data.budgetSummary.otherCurrencyTotals[0]).toEqual({
      currency: 'JPY',
      total: 4500,
      count: 1,
    });
  });

  it('enforces invitation security, expiry, duplicate prevention, RBAC (OWNER/EDITOR/VIEWER), comments, and notifications', async () => {
    const owner = await createAndLogin({ name: 'Owner User', email: 'owner@collab.test' });
    const editor = await createAndLogin({ name: 'Editor User', email: 'editor@collab.test' });
    const viewer = await createAndLogin({ name: 'Viewer User', email: 'viewer@collab.test' });
    const stranger = await createAndLogin({ name: 'Stranger', email: 'stranger@collab.test' });

    const tripRes = await request(app)
      .post('/api/v1/trips')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Alps Group Trek',
        startDate: '2026-09-01',
        endDate: '2026-09-02',
      });
    const tripId = tripRes.body.data.trip.id;

    // Prevent self-invite
    const selfInvite = await request(app)
      .post(`/api/v1/trips/${tripId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'owner@collab.test', role: 'EDITOR' });
    expect(selfInvite.status).toBe(400);

    // Invite editor
    const invEditorRes = await request(app)
      .post(`/api/v1/trips/${tripId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'editor@collab.test', role: 'EDITOR' });
    expect(invEditorRes.status).toBe(201);
    const editorInvId = invEditorRes.body.data.invitation.id;
    const rawToken = invEditorRes.body.data.invitation.token;
    expect(rawToken).toBeTruthy();

    // Token stored as hash only (not plaintext)
    const dbInv = await TripInvitation.findById(editorInvId).lean();
    expect(dbInv.tokenHash).not.toBe(rawToken);

    // Prevent duplicate active invitation
    const dupInv = await request(app)
      .post(`/api/v1/trips/${tripId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'editor@collab.test', role: 'VIEWER' });
    expect(dupInv.status).toBe(409);

    // Stranger cannot accept editor's invitation
    const strangerAccept = await request(app)
      .post(`/api/v1/trips/invitations/${editorInvId}/accept`)
      .set('Authorization', `Bearer ${stranger.token}`);
    expect(strangerAccept.status).toBe(403);

    // Editor accepts invitation via token
    const editorAccept = await request(app)
      .post('/api/v1/trips/invitations/accept-token')
      .set('Authorization', `Bearer ${editor.token}`)
      .send({ token: rawToken });
    expect(editorAccept.status).toBe(200);

    // Invite viewer & test expired invitation rejection
    const invViewerRes = await request(app)
      .post(`/api/v1/trips/${tripId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'viewer@collab.test', role: 'VIEWER' });
    const viewerInvId = invViewerRes.body.data.invitation.id;

    // Force expire viewer's invitation, verify rejection, then issue fresh one
    await TripInvitation.updateOne(
      { _id: viewerInvId },
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );
    const expiredAccept = await request(app)
      .post(`/api/v1/trips/invitations/${viewerInvId}/accept`)
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(expiredAccept.status).toBe(400);
    expect(expiredAccept.body.error.code).toBe('INVITATION_EXPIRED');

    // Re-invite viewer and accept
    const invViewerRes2 = await request(app)
      .post(`/api/v1/trips/${tripId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'viewer@collab.test', role: 'VIEWER' });
    await request(app)
      .post(`/api/v1/trips/invitations/${invViewerRes2.body.data.invitation.id}/accept`)
      .set('Authorization', `Bearer ${viewer.token}`);

    // Get day1
    const itinRes = await request(app)
      .get(`/api/v1/trips/${tripId}/itinerary`)
      .set('Authorization', `Bearer ${editor.token}`);
    const day1Id = itinRes.body.data.days[0].id;

    // EDITOR can add activity, but cannot archive trip or invite members
    const editorAct = await request(app)
      .post(`/api/v1/trips/${tripId}/itinerary/activities`)
      .set('Authorization', `Bearer ${editor.token}`)
      .send({ dayId: day1Id, title: 'Cable Car Ride', activityType: 'TRANSPORTATION' });
    expect(editorAct.status).toBe(201);

    const editorArchiveBlocked = await request(app)
      .post(`/api/v1/trips/${tripId}/archive`)
      .set('Authorization', `Bearer ${editor.token}`);
    expect(editorArchiveBlocked.status).toBe(403);

    // VIEWER can view itinerary, cannot add activity
    const viewerGet = await request(app)
      .get(`/api/v1/trips/${tripId}/itinerary`)
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(viewerGet.status).toBe(200);

    const viewerAddBlocked = await request(app)
      .post(`/api/v1/trips/${tripId}/itinerary/activities`)
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({ dayId: day1Id, title: 'Viewer Should Fail' });
    expect(viewerAddBlocked.status).toBe(403);

    // Comments: viewer posts, editor cannot edit viewer's comment, owner can moderate/delete
    const commentRes = await request(app)
      .post(`/api/v1/trips/${tripId}/comments`)
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({ body: 'Should we pack rain jackets?' });
    expect(commentRes.status).toBe(201);
    const commentId = commentRes.body.data.comment.id;

    const editorEditBlocked = await request(app)
      .patch(`/api/v1/trips/${tripId}/comments/${commentId}`)
      .set('Authorization', `Bearer ${editor.token}`)
      .send({ body: 'Tampered' });
    expect(editorEditBlocked.status).toBe(403);

    const ownerModDelete = await request(app)
      .delete(`/api/v1/trips/${tripId}/comments/${commentId}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(ownerModDelete.status).toBe(200);

    // Verify notifications created
    const inviteNotifs = await Notification.find({
      userId: editor.user._id,
      type: NOTIFICATION_TYPES.TRIP_INVITATION_RECEIVED,
    });
    expect(inviteNotifs.length).toBeGreaterThanOrEqual(1);

    const acceptNotifs = await Notification.find({
      userId: owner.user._id,
      type: NOTIFICATION_TYPES.TRIP_INVITATION_ACCEPTED,
    });
    expect(acceptNotifs.length).toBeGreaterThanOrEqual(1);

    // Verify ItineraryActivity count persisted
    const totalActs = await ItineraryActivity.countDocuments({ tripId });
    expect(totalActs).toBe(1);
  });

  it('supports trip/activity duplication, activity completion progress, deterministic itinerary validation, and IDOR protection', async () => {
    const owner = await createAndLogin({ email: 'phase4-owner2@test.dev', name: 'Owner Two' });
    const stranger = await createAndLogin({ email: 'phase4-stranger@test.dev', name: 'Stranger' });

    const createRes = await request(app)
      .post('/api/v1/trips')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Lisbon Long Weekend',
        startDate: '2027-03-10',
        endDate: '2027-03-11',
        travelerCount: 2,
        budget: { estimatedTotal: 100, currency: 'USD' },
      });
    expect(createRes.status).toBe(201);
    const tripId = createRes.body.data.trip.id;

    const itinRes = await request(app)
      .get(`/api/v1/trips/${tripId}/itinerary`)
      .set('Authorization', `Bearer ${owner.token}`);
    const day1Id = itinRes.body.data.days[0].id;

    // Add 10-hour overlapping activities exceeding budget & missing coordinates/location
    const act1 = await request(app)
      .post(`/api/v1/trips/${tripId}/itinerary/activities`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        dayId: day1Id,
        title: 'Full Day Coast Tour',
        startTime: '08:00',
        endTime: '18:30',
        estimatedCost: 150,
        currency: 'USD',
      });
    expect(act1.status).toBe(201);
    const act1Id = act1.body.data.activity.id;

    const act2 = await request(app)
      .post(`/api/v1/trips/${tripId}/itinerary/activities`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        dayId: day1Id,
        title: 'Alfama Walk',
        startTime: '09:00',
        endTime: '10:30',
        estimatedCost: 20,
        currency: 'USD',
        locationName: 'Alfama, Lisbon',
      });
    expect(act2.status).toBe(201);

    // Deterministic validation
    const valRes = await request(app)
      .post(`/api/v1/trips/${tripId}/validate-itinerary`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(valRes.status).toBe(200);
    const warningCodes = valRes.body.data.validation.warnings.map((w) => w.code);
    const infoCodes = valRes.body.data.validation.info.map((i) => i.code);
    expect(warningCodes).toContain('TIME_OVERLAP');
    expect(warningCodes).toContain('LONG_DAY');
    expect(warningCodes).toContain('BUDGET_EXCEEDED');
    expect(infoCodes).toContain('MISSING_LOCATION');
    expect(infoCodes).toContain('MISSING_COORDINATES');

    // Activity completion & derived progress (does NOT auto-complete trip status)
    const statusRes = await request(app)
      .patch(`/api/v1/trips/${tripId}/itinerary/activities/${act1Id}/status`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ status: 'COMPLETED' });
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.progress.completedActivities).toBe(1);
    expect(statusRes.body.data.progress.completionPercent).toBe(50);

    // Duplicate activity
    const dupActRes = await request(app)
      .post(`/api/v1/trips/${tripId}/itinerary/activities/${act1Id}/duplicate`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(dupActRes.status).toBe(201);
    expect(dupActRes.body.data.activity.title).toContain('(Copy)');
    expect(dupActRes.body.data.activity.status).toBe('PENDING');

    // Duplicate trip
    const dupTripRes = await request(app)
      .post(`/api/v1/trips/${tripId}/duplicate`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(dupTripRes.status).toBe(201);
    expect(dupTripRes.body.data.trip.status).toBe('DRAFT');
    expect(dupTripRes.body.data.trip.title).toContain('(Copy)');

    // IDOR / BOLA check: stranger cannot validate, update status, or duplicate
    const strangerVal = await request(app)
      .post(`/api/v1/trips/${tripId}/validate-itinerary`)
      .set('Authorization', `Bearer ${stranger.token}`);
    expect(strangerVal.status).toBe(403);

    const strangerStatus = await request(app)
      .patch(`/api/v1/trips/${tripId}/itinerary/activities/${act1Id}/status`)
      .set('Authorization', `Bearer ${stranger.token}`)
      .send({ status: 'SKIPPED' });
    expect(strangerStatus.status).toBe(403);
  });
});
