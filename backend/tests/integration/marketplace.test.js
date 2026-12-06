import argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { AuditLog } from '../../src/modules/audit/auditLog.model.js';
import { Notification } from '../../src/modules/notifications/notification.model.js';
import { createNotification } from '../../src/modules/notifications/notification.service.js';
import {
  SELLER_APPLICATION_STATUSES,
  USER_ROLES,
  User,
} from '../../src/modules/users/user.model.js';
import { getMockEmailOutbox } from '../../src/services/email.service.js';
import {
  clearTestDatabase,
  startTestDatabase,
  stopTestDatabase,
} from '../helpers/testDb.js';

describe('Phase 3: Seller Onboarding, Marketplace Listings, Moderation, Inquiries, Booking Requests & Notifications', () => {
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

  function sampleListingPayload(overrides = {}) {
    return {
      title: 'Kyoto Dawn Shrine Walk',
      shortDescription: 'Guided early-morning cultural walk through Fushimi hillside trails.',
      detailedDescription:
        'Explore historic cedar paths, local shrine architecture, and regional tea traditions with a licensed Kyoto guide.',
      category: 'GUIDED_TOURS',
      subcategory: 'Walking Tour',
      serviceLocation: {
        country: 'Japan',
        state: 'Kyoto Prefecture',
        city: 'Kyoto',
        meetingPoint: 'JR Inari Station Gate',
      },
      serviceDuration: { value: 3, unit: 'HOURS' },
      groupCapacity: { min: 1, max: 8 },
      includedServices: ['Licensed English-speaking guide', 'Green tea tasting'],
      excludedServices: ['Personal transit fare'],
      requirements: ['Comfortable walking shoes'],
      importantInformation: 'Starts promptly at 06:30 local time.',
      cancellationInformation: 'Free request cancellation up to 48 hours prior.',
      pricing: {
        amount: 75,
        currency: 'USD',
        unit: 'PER_PERSON',
        description: 'Indicative per-traveler fee',
        pricingType: 'ESTIMATED',
      },
      ...overrides,
    };
  }

  it('enforces seller onboarding, private verification doc access control, and unverified seller listing blocks', async () => {
    const admin = await createAndLogin({
      name: 'Admin',
      email: 'admin@example.com',
      role: USER_ROLES.ADMIN,
    });
    const sellerA = await createAndLogin({
      name: 'Alpine Guides',
      email: 'sellera@example.com',
      role: USER_ROLES.SELLER,
      sellerApplicationStatus: SELLER_APPLICATION_STATUSES.PENDING_VERIFICATION,
    });
    const customer = await createAndLogin({
      name: 'Maya',
      email: 'maya@example.com',
      role: USER_ROLES.CUSTOMER,
    });

    // Unverified seller CANNOT create or submit listings
    const blockedListing = await request(app)
      .post('/api/v1/seller/listings')
      .set('Authorization', `Bearer ${sellerA.token}`)
      .send(sampleListingPayload());
    expect(blockedListing.status).toBe(403);
    expect(blockedListing.body.error.code).toBe('SELLER_NOT_VERIFIED');

    // Customer cannot access seller routes
    const customerBlocked = await request(app)
      .get('/api/v1/seller/profile')
      .set('Authorization', `Bearer ${customer.token}`);
    expect(customerBlocked.status).toBe(403);

    // Seller updates profile
    const profileRes = await request(app)
      .put('/api/v1/seller/profile')
      .set('Authorization', `Bearer ${sellerA.token}`)
      .send({
        businessName: 'Kyoto Heritage Walks',
        businessDescription: 'Licensed cultural walking tour operator in Kyoto Prefecture.',
        businessType: 'LOCAL_GUIDE',
        contactEmail: 'ops@kyotowalks.example.com',
        country: 'Japan',
        city: 'Kyoto',
        serviceCategories: ['GUIDED_TOURS'],
        languages: ['English', 'Japanese'],
      });
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.data.profile.profileCompleted).toBe(true);

    // Upload private verification PDF
    const docRes = await request(app)
      .post('/api/v1/seller/verification-documents')
      .set('Authorization', `Bearer ${sellerA.token}`)
      .field('documentType', 'TOURISM_LICENSE')
      .field('notes', 'Kyoto Prefectural guide license')
      .attach('document', Buffer.from('%PDF-1.4 sample'), {
        filename: 'license.pdf',
        contentType: 'application/pdf',
      });
    expect(docRes.status).toBe(201);
    const docId = docRes.body.data.profile.submittedDocuments[0].id;

    // Customer cannot inspect private verification document via admin endpoint
    const custDocAttempt = await request(app)
      .get(`/api/v1/admin/sellers/${sellerA.user._id}/documents/${docId}`)
      .set('Authorization', `Bearer ${customer.token}`);
    expect(custDocAttempt.status).toBe(403);

    // Owner and Admin CAN access private document
    const ownerAccess = await request(app)
      .get(`/api/v1/seller/verification-documents/${docId}/access`)
      .set('Authorization', `Bearer ${sellerA.token}`);
    expect(ownerAccess.status).toBe(200);
    expect(ownerAccess.body.data.publicId).toContain('wanderwise/private-seller-docs/');

    const adminAccess = await request(app)
      .get(`/api/v1/admin/sellers/${sellerA.user._id}/documents/${docId}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(adminAccess.status).toBe(200);

    // Admin approves seller -> SellerProfile synced + notification + email
    const approveRes = await request(app)
      .patch(`/api/v1/admin/sellers/${sellerA.user._id}/approve`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(approveRes.status).toBe(200);

    const statusRes = await request(app)
      .get('/api/v1/seller/verification-status')
      .set('Authorization', `Bearer ${sellerA.token}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.verificationStatus).toBe('VERIFIED');

    const sellerNotifs = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${sellerA.token}`);
    expect(sellerNotifs.status).toBe(200);
    expect(sellerNotifs.body.data.items.some((n) => n.type === 'SELLER_VERIFICATION_APPROVED')).toBe(
      true
    );
  });

  it('supports listing creation, ownership isolation, moderation lifecycle, material edit re-review, and public privacy', async () => {
    const admin = await createAndLogin({
      name: 'Admin',
      email: 'admin@example.com',
      role: USER_ROLES.ADMIN,
    });
    const sellerA = await createAndLogin({
      name: 'Seller A',
      email: 'sellera@example.com',
      role: USER_ROLES.SELLER,
      sellerApplicationStatus: SELLER_APPLICATION_STATUSES.VERIFIED,
    });
    const sellerB = await createAndLogin({
      name: 'Seller B',
      email: 'sellerb@example.com',
      role: USER_ROLES.SELLER,
      sellerApplicationStatus: SELLER_APPLICATION_STATUSES.VERIFIED,
    });

    await request(app)
      .put('/api/v1/seller/profile')
      .set('Authorization', `Bearer ${sellerA.token}`)
      .send({
        businessName: 'Seller A Tours',
        businessDescription: 'Guided walking tours in Japan.',
        businessType: 'TOUR_OPERATOR',
        contactEmail: 'a@example.com',
        country: 'Japan',
        city: 'Kyoto',
      });

    // Create listing draft
    const createRes = await request(app)
      .post('/api/v1/seller/listings')
      .set('Authorization', `Bearer ${sellerA.token}`)
      .send(sampleListingPayload());
    expect(createRes.status).toBe(201);
    const listingId = createRes.body.data.listing.id;
    const listingSlug = createRes.body.data.listing.slug;
    expect(createRes.body.data.listing.status).toBe('DRAFT');

    // Seller B cannot read, edit, or submit Seller A's listing
    expect(
      (
        await request(app)
          .get(`/api/v1/seller/listings/${listingId}`)
          .set('Authorization', `Bearer ${sellerB.token}`)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/seller/listings/${listingId}`)
          .set('Authorization', `Bearer ${sellerB.token}`)
          .send({ title: 'Hijacked Title' })
      ).status
    ).toBe(403);

    // Draft is hidden from public marketplace
    const pubBefore = await request(app).get('/api/v1/marketplace/listings');
    expect(pubBefore.body.data.items).toHaveLength(0);

    // Seller submits listing -> PENDING_REVIEW
    const submitRes = await request(app)
      .post(`/api/v1/seller/listings/${listingId}/submit`)
      .set('Authorization', `Bearer ${sellerA.token}`);
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.data.listing.status).toBe('PENDING_REVIEW');

    // Admin rejects first, then seller resubmits, then Admin approves
    const rejectRes = await request(app)
      .patch(`/api/v1/admin/listings/${listingId}/reject`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ reason: 'Please clarify meeting point accessibility.' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.listing.status).toBe('REJECTED');

    await request(app)
      .post(`/api/v1/seller/listings/${listingId}/submit`)
      .set('Authorization', `Bearer ${sellerA.token}`);

    const approveRes = await request(app)
      .patch(`/api/v1/admin/listings/${listingId}/approve`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.listing.status).toBe('PUBLISHED');

    // Public discovery now returns listing + verified seller summary without private fields
    const pubAfter = await request(app).get('/api/v1/marketplace/listings?category=GUIDED_TOURS');
    expect(pubAfter.status).toBe(200);
    expect(pubAfter.body.data.items).toHaveLength(1);
    expect(pubAfter.body.data.items[0].seller.submittedDocuments).toBeUndefined();

    const detailRes = await request(app).get(`/api/v1/marketplace/listings/${listingSlug}`);
    expect(detailRes.status).toBe(200);

    // Material pricing update by seller on PUBLISHED listing automatically triggers PENDING_REVIEW
    const editPublished = await request(app)
      .patch(`/api/v1/seller/listings/${listingId}`)
      .set('Authorization', `Bearer ${sellerA.token}`)
      .send({
        pricing: {
          amount: 95,
          currency: 'USD',
          unit: 'PER_PERSON',
          pricingType: 'ESTIMATED',
        },
      });
    expect(editPublished.status).toBe(200);
    expect(editPublished.body.data.listing.status).toBe('PENDING_REVIEW');

    // Re-approve, then test Admin suspension hides listing and blocks seller edits
    await request(app)
      .patch(`/api/v1/admin/listings/${listingId}/approve`)
      .set('Authorization', `Bearer ${admin.token}`);

    const suspendRes = await request(app)
      .patch(`/api/v1/admin/listings/${listingId}/suspend`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ reason: 'Temporarily suspended pending permit update.' });
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.data.listing.status).toBe('SUSPENDED');

    const editSuspended = await request(app)
      .patch(`/api/v1/seller/listings/${listingId}`)
      .set('Authorization', `Bearer ${sellerA.token}`)
      .send({ title: 'Try Bypass' });
    expect(editSuspended.status).toBe(403);

    const pubSuspended = await request(app).get('/api/v1/marketplace/listings');
    expect(pubSuspended.body.data.items).toHaveLength(0);
  });

  it('executes inquiry and booking request workflows, ownership boundaries, invalid state rejections, and deduplicated notifications', async () => {
    const admin = await createAndLogin({
      name: 'Admin',
      email: 'admin@example.com',
      role: USER_ROLES.ADMIN,
    });
    const seller = await createAndLogin({
      name: 'Seller One',
      email: 'seller1@example.com',
      role: USER_ROLES.SELLER,
      sellerApplicationStatus: SELLER_APPLICATION_STATUSES.VERIFIED,
    });
    const sellerOther = await createAndLogin({
      name: 'Seller Two',
      email: 'seller2@example.com',
      role: USER_ROLES.SELLER,
      sellerApplicationStatus: SELLER_APPLICATION_STATUSES.VERIFIED,
    });
    const customer = await createAndLogin({
      name: 'Customer One',
      email: 'cust1@example.com',
      role: USER_ROLES.CUSTOMER,
    });
    const customerOther = await createAndLogin({
      name: 'Customer Two',
      email: 'cust2@example.com',
      role: USER_ROLES.CUSTOMER,
    });

    await request(app)
      .put('/api/v1/seller/profile')
      .set('Authorization', `Bearer ${seller.token}`)
      .send({
        businessName: 'Seller One Tours',
        businessDescription: 'Verified tour company.',
        businessType: 'TOUR_OPERATOR',
        contactEmail: 's1@example.com',
        country: 'Japan',
        city: 'Kyoto',
      });

    const createRes = await request(app)
      .post('/api/v1/seller/listings')
      .set('Authorization', `Bearer ${seller.token}`)
      .send(sampleListingPayload());
    const listingId = createRes.body.data.listing.id;

    await request(app)
      .post(`/api/v1/seller/listings/${listingId}/submit`)
      .set('Authorization', `Bearer ${seller.token}`);
    await request(app)
      .patch(`/api/v1/admin/listings/${listingId}/approve`)
      .set('Authorization', `Bearer ${admin.token}`);

    // 1. Inquiry workflow
    const inquiryRes = await request(app)
      .post(`/api/v1/marketplace/listings/${listingId}/inquiries`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({
        subject: 'Accessibility question',
        message: 'Is the lower shrine path paved for strollers?',
      });
    expect(inquiryRes.status).toBe(201);
    const inquiryId = inquiryRes.body.data.inquiry.id;

    // Other seller / other customer blocked
    expect(
      (
        await request(app)
          .get(`/api/v1/seller/inquiries/${inquiryId}`)
          .set('Authorization', `Bearer ${sellerOther.token}`)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/v1/customer/inquiries/${inquiryId}`)
          .set('Authorization', `Bearer ${customerOther.token}`)
      ).status
    ).toBe(403);

    // Seller responds, then customer closes
    const respondInq = await request(app)
      .post(`/api/v1/seller/inquiries/${inquiryId}/respond`)
      .set('Authorization', `Bearer ${seller.token}`)
      .send({ responseMessage: 'Yes, the lower approach is paved and step-free.' });
    expect(respondInq.status).toBe(200);
    expect(respondInq.body.data.inquiry.status).toBe('RESPONDED');

    const closeInq = await request(app)
      .post(`/api/v1/customer/inquiries/${inquiryId}/close`)
      .set('Authorization', `Bearer ${customer.token}`);
    expect(closeInq.status).toBe(200);
    expect(closeInq.body.data.inquiry.status).toBe('CLOSED');

    // Responding to closed inquiry fails
    const respondClosed = await request(app)
      .post(`/api/v1/seller/inquiries/${inquiryId}/respond`)
      .set('Authorization', `Bearer ${seller.token}`)
      .send({ responseMessage: 'Late follow-up' });
    expect(respondClosed.status).toBe(400);

    // 2. Booking Request workflow
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const pastDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();

    const pastReq = await request(app)
      .post(`/api/v1/marketplace/listings/${listingId}/booking-requests`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ requestedDate: pastDate, requestedGroupSize: 2 });
    expect(pastReq.status).toBe(400);

    const overCapReq = await request(app)
      .post(`/api/v1/marketplace/listings/${listingId}/booking-requests`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ requestedDate: futureDate, requestedGroupSize: 25 });
    expect(overCapReq.status).toBe(400);

    const reqOk = await request(app)
      .post(`/api/v1/marketplace/listings/${listingId}/booking-requests`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({
        requestedDate: futureDate,
        requestedGroupSize: 3,
        customerMessage: 'Morning departure preferred.',
      });
    expect(reqOk.status).toBe(201);
    const reqId = reqOk.body.data.bookingRequest.id;
    expect(reqOk.body.data.bookingRequest.status).toBe('PENDING');

    // Duplicate pending request on same date blocked
    const dupReq = await request(app)
      .post(`/api/v1/marketplace/listings/${listingId}/booking-requests`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ requestedDate: futureDate, requestedGroupSize: 3 });
    expect(dupReq.status).toBe(409);

    // Seller accepts request
    const acceptRes = await request(app)
      .post(`/api/v1/seller/booking-requests/${reqId}/respond`)
      .set('Authorization', `Bearer ${seller.token}`)
      .send({
        decision: 'ACCEPT',
        responseMessage: 'We have space for 3 travelers on that morning.',
      });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.bookingRequest.status).toBe('ACCEPTED');

    // Customer cannot cancel an already ACCEPTED request
    const cancelAccepted = await request(app)
      .post(`/api/v1/customer/booking-requests/${reqId}/cancel`)
      .set('Authorization', `Bearer ${customer.token}`);
    expect(cancelAccepted.status).toBe(400);

    // Second request -> customer cancels while PENDING; third -> seller rejects with reason
    const futureDate2 = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
    const req2 = await request(app)
      .post(`/api/v1/marketplace/listings/${listingId}/booking-requests`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ requestedDate: futureDate2, requestedGroupSize: 2 });
    const cancelPending = await request(app)
      .post(`/api/v1/customer/booking-requests/${req2.body.data.bookingRequest.id}/cancel`)
      .set('Authorization', `Bearer ${customer.token}`);
    expect(cancelPending.status).toBe(200);
    expect(cancelPending.body.data.bookingRequest.status).toBe('CANCELLED');

    const futureDate3 = new Date(Date.now() + 21 * 24 * 60 * 60 * 1000).toISOString();
    const req3 = await request(app)
      .post(`/api/v1/marketplace/listings/${listingId}/booking-requests`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ requestedDate: futureDate3, requestedGroupSize: 2 });
    const rejectPending = await request(app)
      .post(`/api/v1/seller/booking-requests/${req3.body.data.bookingRequest.id}/respond`)
      .set('Authorization', `Bearer ${seller.token}`)
      .send({
        decision: 'REJECT',
        rejectionReason: 'Guide unavailable on that specific holiday.',
      });
    expect(rejectPending.status).toBe(200);
    expect(rejectPending.body.data.bookingRequest.status).toBe('REJECTED');

    // Real analytics & dashboard reflect actual counts
    const dashRes = await request(app)
      .get('/api/v1/seller/dashboard')
      .set('Authorization', `Bearer ${seller.token}`);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.counts.publishedListings).toBe(1);

    const analyticsRes = await request(app)
      .get('/api/v1/seller/analytics')
      .set('Authorization', `Bearer ${seller.token}`);
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.data.hasData).toBe(true);
    expect(analyticsRes.body.data.listingPerformance[0].bookingRequests).toBe(3);

    // Notification deduplication prevents duplicate email on retry
    const outboxBefore = getMockEmailOutbox().length;
    await createNotification({
      userId: customer.user._id,
      type: 'INQUIRY_RESPONDED',
      title: 'Dedupe test',
      message: 'Should only send once',
      dedupeKey: 'retry_dedupe_key_1',
    });
    await createNotification({
      userId: customer.user._id,
      type: 'INQUIRY_RESPONDED',
      title: 'Dedupe test',
      message: 'Should only send once',
      dedupeKey: 'retry_dedupe_key_1',
    });
    expect(getMockEmailOutbox().length).toBe(outboxBefore + 1);
    expect(await Notification.countDocuments({ dedupeKey: 'retry_dedupe_key_1' })).toBe(1);

    // Audit logs recorded for listing & request actions
    expect(await AuditLog.countDocuments({ entityType: 'LISTING' })).toBeGreaterThanOrEqual(3);
  });
});
