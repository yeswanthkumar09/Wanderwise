import argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { Destination, DESTINATION_STATUSES } from '../../src/modules/destinations/destination.model.js';
import { Attraction } from '../../src/modules/travelData/models/attraction.model.js';
import { KNOWLEDGE_PUBLICATION_STATUSES } from '../../src/modules/travelData/models/provenance.schema.js';
import { SellerProfile } from '../../src/modules/sellers/sellerProfile.model.js';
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

describe('Provider Travel Packages (Fixed & Flexible): Validation, Moderation, Discovery & Trip Conversion', () => {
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

  async function createVerifiedUser({ name, email, role, verifiedSeller = false }) {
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
      sellerApplicationStatus:
        role === USER_ROLES.SELLER
          ? verifiedSeller
            ? SELLER_APPLICATION_STATUSES.VERIFIED
            : SELLER_APPLICATION_STATUSES.PENDING_VERIFICATION
          : SELLER_APPLICATION_STATUSES.NONE,
    });
    if (role === USER_ROLES.SELLER) {
      await SellerProfile.create({
        userId: user._id,
        businessName: `${name} Expeditions`,
        businessType: 'TOUR_OPERATOR',
        country: 'India',
        city: 'Jaipur',
        verificationStatus: verifiedSeller
          ? SELLER_APPLICATION_STATUSES.VERIFIED
          : SELLER_APPLICATION_STATUSES.PENDING_VERIFICATION,
      });
    }
    const loginRes = await request(app).post('/api/v1/auth/login').send({ email, password });
    return { user, token: loginRes.body.data.accessToken };
  }

  it('validates fixed & flexible packages, enforces seller ownership & moderation, and converts accepted booking to trip', async () => {
    const { user: admin, token: adminToken } = await createVerifiedUser({
      name: 'Admin',
      email: 'admin@pkg.test',
      role: USER_ROLES.ADMIN,
    });
    const { token: sellerToken } = await createVerifiedUser({
      name: 'Himalaya',
      email: 'seller1@pkg.test',
      role: USER_ROLES.SELLER,
      verifiedSeller: true,
    });
    const { token: otherSellerToken } = await createVerifiedUser({
      name: 'Other',
      email: 'seller2@pkg.test',
      role: USER_ROLES.SELLER,
      verifiedSeller: true,
    });
    const { token: unverifiedToken } = await createVerifiedUser({
      name: 'Unverified',
      email: 'unverified@pkg.test',
      role: USER_ROLES.SELLER,
      verifiedSeller: false,
    });
    const { token: customerToken } = await createVerifiedUser({
      name: 'Aarav',
      email: 'cust@pkg.test',
      role: USER_ROLES.CUSTOMER,
    });

    const dest = await Destination.create({
      name: 'Jaipur',
      slug: 'jaipur-pkg-test',
      shortDescription: 'Heritage Pink City in Rajasthan.',
      detailedDescription: 'Jaipur combines historic Rajput forts, bazaars, and craft traditions.',
      country: 'India',
      countryCode: 'IN',
      stateProvince: 'Rajasthan',
      cityLocality: 'Jaipur',
      destinationType: 'CITY',
      status: DESTINATION_STATUSES.PUBLISHED,
      createdBy: admin._id,
      updatedBy: admin._id,
    });

    const amberAttr = await Attraction.create({
      name: 'Amber Fort',
      slug: 'amber-fort-pkg-test',
      destinationId: dest._id,
      shortDescription: 'Hilltop Rajput fort complex reflected in Maota Lake near Jaipur.',
      description: 'Historic sandstone hilltop fortification and palace complex north of Jaipur.',
      category: 'HISTORICAL',
      coordinates: { latitude: 26.9855, longitude: 75.8513 },
      publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
      createdBy: admin._id,
    });

    // Unverified seller blocked from creating listing
    const unverifiedRes = await request(app)
      .post('/api/v1/seller/listings')
      .set('Authorization', `Bearer ${unverifiedToken}`)
      .send({ title: 'Blocked' });
    expect(unverifiedRes.status).toBe(403);

    // Invalid fixed-departure schedule (endDate < startDate) rejected
    const badFixedRes = await request(app)
      .post('/api/v1/seller/listings')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        title: 'Invalid Schedule Package',
        shortDescription: 'A test package with invalid schedule dates.',
        detailedDescription: 'Detailed description for invalid schedule test package.',
        category: 'TRAVEL_PACKAGES',
        serviceLocation: { country: 'India', state: 'Rajasthan', city: 'Jaipur' },
        destinationId: String(dest._id),
        pricing: { amount: 12000, currency: 'INR', unit: 'PER_PERSON', pricingType: 'FIXED' },
        packageDetails: {
          packageType: 'FIXED_DEPARTURE',
          durationDays: 3,
          durationNights: 2,
          itinerary: [{ dayNumber: 1, title: 'Arrival', activities: ['Check-in'] }],
          departureSchedules: [
            { startDate: '2027-05-10', endDate: '2027-05-05', capacity: 10 },
          ],
        },
      });
    expect(badFixedRes.status).toBe(400);

    // Verified seller creates valid FIXED_DEPARTURE package
    const fixedCreateRes = await request(app)
      .post('/api/v1/seller/listings')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        title: 'Jaipur Heritage Fixed Departure',
        shortDescription: 'Guided 3-day Rajput heritage circuit with fixed group departures.',
        detailedDescription: 'Explore Amber Fort, Jantar Mantar, and local craft workshops across three guided days.',
        category: 'TRAVEL_PACKAGES',
        serviceLocation: { country: 'India', state: 'Rajasthan', city: 'Jaipur' },
        destinationId: String(dest._id),
        pricing: { amount: 15000, currency: 'INR', unit: 'PER_PERSON', pricingType: 'FIXED' },
        packageDetails: {
          packageType: 'FIXED_DEPARTURE',
          durationDays: 3,
          durationNights: 2,
          travelStyle: 'HERITAGE',
          activityCategories: ['heritage-exploration'],
          itinerary: [
            { dayNumber: 1, title: 'Walled City Walk', activities: ['Jantar Mantar', 'Hawa Mahal'] },
            {
              dayNumber: 2,
              title: 'Amber Fort',
              description: 'Morning hilltop tour followed by bazaar stroll.',
              activities: ['Amber Fort guided tour', 'Craft Bazaar Stop'],
              attractionIds: [String(amberAttr._id)],
              location: 'Amer Road, Jaipur',
            },
          ],
          departureSchedules: [
            {
              scheduleId: 'dep-nov-2027',
              startDate: '2027-11-10',
              endDate: '2027-11-12',
              capacity: 12,
              minGroupSize: 2,
            },
          ],
          inclusions: ['2 nights heritage stay', 'Local guide'],
          exclusions: ['Flights'],
          cancellationPolicy: 'Free cancellation up to 7 days before departure.',
          groupSize: { min: 2, max: 12 },
        },
      });
    expect(fixedCreateRes.status).toBe(201);
    const fixedId = fixedCreateRes.body.data.listing.id;

    // Verified seller creates FLEXIBLE package
    const flexCreateRes = await request(app)
      .post('/api/v1/seller/listings')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        title: 'Jaipur Flexible Craft Retreat',
        shortDescription: 'Custom-date 2-day artisan and culinary immersion in Jaipur.',
        detailedDescription: 'Request your preferred dates for a private two-day block-printing and food tour.',
        category: 'TRAVEL_PACKAGES',
        serviceLocation: { country: 'India', state: 'Rajasthan', city: 'Jaipur' },
        destinationId: String(dest._id),
        pricing: { amount: 9500, currency: 'INR', unit: 'PER_PERSON', pricingType: 'ESTIMATED' },
        packageDetails: {
          packageType: 'FLEXIBLE',
          durationDays: 2,
          durationNights: 1,
          itinerary: [{ dayNumber: 1, title: 'Craft Walk', activities: ['Sanganer workshop'] }],
          flexibleDatePolicy: { minAdvanceDays: 5, notes: 'Subject to artisan studio schedule' },
          groupSize: { min: 1, max: 6 },
        },
      });
    expect(flexCreateRes.status).toBe(201);
    const flexId = flexCreateRes.body.data.listing.id;

    // Another seller cannot modify this package
    const hijackRes = await request(app)
      .patch(`/api/v1/seller/listings/${fixedId}`)
      .set('Authorization', `Bearer ${otherSellerToken}`)
      .send({ title: 'Hijacked' });
    expect(hijackRes.status).toBe(403);

    // Submit & Admin approve both
    expect((await request(app).post(`/api/v1/seller/listings/${fixedId}/submit`).set('Authorization', `Bearer ${sellerToken}`)).status).toBe(200);
    expect((await request(app).post(`/api/v1/seller/listings/${flexId}/submit`).set('Authorization', `Bearer ${sellerToken}`)).status).toBe(200);
    expect((await request(app).patch(`/api/v1/admin/listings/${fixedId}/approve`).set('Authorization', `Bearer ${adminToken}`).send({})).status).toBe(200);
    expect((await request(app).patch(`/api/v1/admin/listings/${flexId}/approve`).set('Authorization', `Bearer ${adminToken}`).send({})).status).toBe(200);

    // Public discovery filters by packageType=FIXED_DEPARTURE and omits full itinerary in summary
    const pubFixed = await request(app)
      .get('/api/v1/marketplace/listings')
      .query({ category: 'TRAVEL_PACKAGES', packageType: 'FIXED_DEPARTURE' });
    expect(pubFixed.status).toBe(200);
    expect(pubFixed.body.data.items).toHaveLength(1);
    expect(pubFixed.body.data.items[0].packageDetails.itinerary).toBeUndefined();

    // Fixed-departure booking request without valid departureScheduleId is rejected
    const badBookRes = await request(app)
      .post(`/api/v1/marketplace/listings/${fixedId}/booking-requests`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ requestedGroupSize: 2, departureScheduleId: 'non-existent' });
    expect(badBookRes.status).toBe(400);

    // Valid fixed-departure booking request succeeds
    const fixedBookRes = await request(app)
      .post(`/api/v1/marketplace/listings/${fixedId}/booking-requests`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ requestedGroupSize: 2, departureScheduleId: 'dep-nov-2027', customerMessage: 'Looking forward!' });
    expect(fixedBookRes.status).toBe(201);
    const bookingId = fixedBookRes.body.data.bookingRequest.id;
    expect(fixedBookRes.body.data.bookingRequest.packageType).toBe('FIXED_DEPARTURE');

    // Cannot convert PENDING booking request to trip
    const prematureTripRes = await request(app)
      .post(`/api/v1/customer/booking-requests/${bookingId}/create-trip`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(prematureTripRes.status).toBe(400);

    // Seller accepts request
    const acceptRes = await request(app)
      .post(`/api/v1/seller/booking-requests/${bookingId}/respond`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ decision: 'ACCEPT', responseMessage: 'Confirmed for November departure.' });
    expect(acceptRes.status).toBe(200);

    // Customer explicitly converts accepted booking request to personal Trip
    const tripRes = await request(app)
      .post(`/api/v1/customer/booking-requests/${bookingId}/create-trip`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(tripRes.status).toBe(201);
    expect(tripRes.body.data.trip.title).toBe('Jaipur Heritage Fixed Departure');

    const itinRes = await request(app)
      .get(`/api/v1/trips/${tripRes.body.data.trip.id}/itinerary`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(itinRes.status).toBe(200);
    const day1 = itinRes.body.data.days.find((d) => d.dayNumber === 1);
    const day2 = itinRes.body.data.days.find((d) => d.dayNumber === 2);
    expect(day1.activities.map((a) => a.title)).toEqual(['Jantar Mantar', 'Hawa Mahal']);
    expect(day1.activities[0].coordinates).toEqual({ lat: null, lng: null });
    expect(day2.activities[0].title).toBe('Amber Fort guided tour');
    expect(day2.activities[0].attractionId).toBe(String(amberAttr._id));
    expect(day2.activities[0].coordinates).toEqual({ lat: 26.9855, lng: 75.8513 });
    expect(day2.activities[1].title).toBe('Craft Bazaar Stop');
    expect(day2.activities[1].description).toBe('Morning hilltop tour followed by bazaar stroll.');
    expect(day2.activities[1].order).toBe(1);
    expect(day2.activities[1].locationName).toBe('Amer Road, Jaipur');
    expect(day2.activities[1].coordinates).toEqual({ lat: null, lng: null });

    // Flexible package enforces minAdvanceDays (tomorrow < 5 days -> rejected)
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const flexTooSoon = await request(app)
      .post(`/api/v1/marketplace/listings/${flexId}/booking-requests`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ requestedDate: tomorrow, requestedGroupSize: 2 });
    expect(flexTooSoon.status).toBe(400);
  });
});
