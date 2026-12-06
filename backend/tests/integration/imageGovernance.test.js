import argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { Destination, DESTINATION_STATUSES } from '../../src/modules/destinations/destination.model.js';
import { MediaAsset } from '../../src/modules/destinations/mediaAsset.model.js';
import { SellerProfile } from '../../src/modules/sellers/sellerProfile.model.js';
import { Attraction } from '../../src/modules/travelData/models/attraction.model.js';
import { KNOWLEDGE_PUBLICATION_STATUSES } from '../../src/modules/travelData/models/provenance.schema.js';
import {
  SELLER_APPLICATION_STATUSES,
  USER_ROLES,
  User,
} from '../../src/modules/users/user.model.js';
import { runImageQualityAudit } from '../../src/scripts/auditImages.js';
import {
  clearTestDatabase,
  startTestDatabase,
  stopTestDatabase,
} from '../helpers/testDb.js';

const VALID_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63f80f00000101000518d84d0000000049454e44ae426082',
  'hex'
);
const VALID_JPEG = Buffer.concat([Buffer.from('ffd8ffe000104a4649460001', 'hex'), Buffer.from('0000ffd9', 'hex')]);

describe('Place-Specific Visual Content, Media Ownership, Moderation & Audit', () => {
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
        businessName: `${name} Travels`,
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

  it('validates image signatures, enforces seller ownership & blocks AI imagery on provider packages', async () => {
    const { user: admin, token: adminToken } = await createVerifiedUser({
      name: 'Admin',
      email: 'admin@media.test',
      role: USER_ROLES.ADMIN,
    });
    const { token: seller1Token } = await createVerifiedUser({
      name: 'Seller One',
      email: 'seller1@media.test',
      role: USER_ROLES.SELLER,
      verifiedSeller: true,
    });
    const { token: seller2Token } = await createVerifiedUser({
      name: 'Seller Two',
      email: 'seller2@media.test',
      role: USER_ROLES.SELLER,
      verifiedSeller: true,
    });

    // Spoofed JPEG content rejected
    const spoofRes = await request(app)
      .post('/api/v1/seller/media/listings')
      .set('Authorization', `Bearer ${seller1Token}`)
      .attach('image', Buffer.from('not really a jpeg image!'), {
        filename: 'spoof.jpg',
        contentType: 'image/jpeg',
      });
    expect(spoofRes.status).toBe(400);
    expect(spoofRes.body.error.code).toBe('INVALID_FILE_CONTENT');

    // Valid seller uploads
    const upCover = await request(app)
      .post('/api/v1/seller/media/listings')
      .set('Authorization', `Bearer ${seller1Token}`)
      .field('altText', 'Amber Fort morning courtyard tour')
      .attach('image', VALID_JPEG, { filename: 'amber.jpg', contentType: 'image/jpeg' });
    expect(upCover.status).toBe(201);
    expect(upCover.body.data.media.url).toContain('/media/public/');
    expect(upCover.body.data.media.sourceType).toBe('PROVIDER_UPLOAD');
    expect(upCover.body.data.media.verificationStatus).toBe('UNVERIFIED');

    const upStay = await request(app)
      .post('/api/v1/seller/media/listings')
      .set('Authorization', `Bearer ${seller1Token}`)
      .field('altText', 'Heritage haveli twin room')
      .attach('image', VALID_PNG, { filename: 'stay.png', contentType: 'image/png' });
    expect(upStay.status).toBe(201);

    // Other seller cannot attach Seller One's media asset
    const stolenRes = await request(app)
      .post('/api/v1/seller/listings')
      .set('Authorization', `Bearer ${seller2Token}`)
      .send({
        title: 'Unauthorized Media Package',
        shortDescription: 'Attempting to use another provider uploaded image.',
        detailedDescription: 'Long description attempting cross-seller media attachment.',
        category: 'TRAVEL_PACKAGES',
        serviceLocation: { country: 'India', state: 'Rajasthan', city: 'Jaipur' },
        pricing: { amount: 9000, currency: 'INR', unit: 'PER_PERSON', pricingType: 'FIXED' },
        coverImage: { publicId: upCover.body.data.media.publicId, altText: 'Stolen' },
      });
    expect(stolenRes.status).toBe(403);
    expect(stolenRes.body.error.code).toBe('MEDIA_OWNERSHIP_FORBIDDEN');

    // Admin creates AI_GENERATED asset -> Seller cannot attach it to a listing
    const aiAsset = await MediaAsset.create({
      publicId: 'wanderwise/ai-test-1',
      url: '/images/destinations/manali.jpg',
      folder: 'wanderwise',
      mimeType: 'image/jpeg',
      bytes: 12000,
      provider: 'local',
      visibility: 'PUBLIC',
      altText: 'AI mountain scene',
      sourceType: 'AI_GENERATED',
      verificationStatus: 'VERIFIED',
      uploadedBy: admin._id,
    });
    // Still fails ownership first if different uploader; verify even if owned by seller (e.g. legacy):
    const sellerAiAsset = await MediaAsset.create({
      publicId: 'wanderwise/ai-seller-blocked',
      url: '/images/destinations/kyoto.jpg',
      folder: 'wanderwise',
      mimeType: 'image/jpeg',
      bytes: 12000,
      provider: 'local',
      visibility: 'PUBLIC',
      altText: 'Generated room',
      sourceType: 'AI_GENERATED',
      verificationStatus: 'VERIFIED',
      uploadedBy: (await User.findOne({ email: 'seller1@media.test' }))._id,
    });
    expect(aiAsset._id).toBeDefined();

    const aiPkgRes = await request(app)
      .post('/api/v1/seller/listings')
      .set('Authorization', `Bearer ${seller1Token}`)
      .send({
        title: 'Blocked AI Room Package',
        shortDescription: 'Package attempting to attach AI-generated imagery.',
        detailedDescription: 'AI generated hotel room imagery must not pass provider package validation.',
        category: 'TRAVEL_PACKAGES',
        serviceLocation: { country: 'India', state: 'Rajasthan', city: 'Jaipur' },
        pricing: { amount: 9000, currency: 'INR', unit: 'PER_PERSON', pricingType: 'FIXED' },
        coverImage: { publicId: sellerAiAsset.publicId, altText: 'Generated' },
      });
    expect(aiPkgRes.status).toBe(400);
    expect(aiPkgRes.body.error.code).toBe('AI_MEDIA_FORBIDDEN_FOR_PROVIDER');

    // Seller creates valid package with cover + gallery + day-wise + accommodation images
    const pkgRes = await request(app)
      .post('/api/v1/seller/listings')
      .set('Authorization', `Bearer ${seller1Token}`)
      .send({
        title: 'Jaipur Authentic Heritage Stay & Tour',
        shortDescription: 'Guided Jaipur heritage circuit with verified stay photos.',
        detailedDescription: 'Includes guided forts walk and local heritage accommodation in Jaipur.',
        category: 'TRAVEL_PACKAGES',
        serviceLocation: { country: 'India', state: 'Rajasthan', city: 'Jaipur' },
        pricing: { amount: 14000, currency: 'INR', unit: 'PER_PERSON', pricingType: 'FIXED' },
        coverImage: { publicId: upCover.body.data.media.publicId, altText: 'Amber Fort view' },
        gallery: [{ publicId: upStay.body.data.media.publicId, altText: 'Heritage courtyard' }],
        packageDetails: {
          packageType: 'FLEXIBLE',
          durationDays: 2,
          durationNights: 1,
          accommodationImages: [{ publicId: upStay.body.data.media.publicId, altText: 'Twin room' }],
          activityImages: [{ publicId: upCover.body.data.media.publicId, altText: 'Fort tour' }],
          itinerary: [
            {
              dayNumber: 1,
              title: 'Amber Fort Arrival',
              activities: ['Fort walk'],
              images: [{ publicId: upCover.body.data.media.publicId, altText: 'Day 1 fort stop' }],
            },
          ],
        },
      });
    expect(pkgRes.status).toBe(201);
    const pkgId = pkgRes.body.data.listing.id;

    expect((await request(app).post(`/api/v1/seller/listings/${pkgId}/submit`).set('Authorization', `Bearer ${seller1Token}`)).status).toBe(200);
    expect((await request(app).patch(`/api/v1/admin/listings/${pkgId}/approve`).set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);

    // Summary listing response omits heavy gallery & package itinerary/accommodation images
    const listPub = await request(app).get('/api/v1/marketplace/listings');
    expect(listPub.status).toBe(200);
    expect(listPub.body.data.items[0].coverImage.url).toBe(upCover.body.data.media.url);
    expect(listPub.body.data.items[0].gallery).toEqual([]);
    expect(listPub.body.data.items[0].packageDetails.itinerary).toBeUndefined();

    // Detail endpoint includes full gallery, day-wise, and accommodation photos
    const detailPub = await request(app).get(`/api/v1/marketplace/listings/${pkgRes.body.data.listing.slug}`);
    expect(detailPub.status).toBe(200);
    expect(detailPub.body.data.listing.gallery.length).toBe(1);
    expect(detailPub.body.data.listing.packageDetails.accommodationImages.length).toBe(1);
    expect(detailPub.body.data.listing.packageDetails.itinerary[0].images.length).toBe(1);
  });

  it('moderates media assets, hides rejected images publicly, blocks publishing rejected assets, and runs quality audit', async () => {
    const { user: admin, token: adminToken } = await createVerifiedUser({
      name: 'Admin',
      email: 'admin2@media.test',
      role: USER_ROLES.ADMIN,
    });

    const uploadRes = await request(app)
      .post('/api/v1/admin/media/destinations')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('altText', 'Hawa Mahal east facade in Jaipur')
      .field('caption', 'Pink sandstone facade in Jaipur')
      .field('sourceType', 'CURATED_PHOTOGRAPH')
      .field('sourceUrl', 'https://commons.wikimedia.org/wiki/File:Hawa_Mahal_test.jpg')
      .field('attribution', 'Test Wikimedia Contributor')
      .field('license', 'CC BY-SA 4.0')
      .attach('image', VALID_JPEG, { filename: 'hawa.jpg', contentType: 'image/jpeg' });
    expect(uploadRes.status).toBe(201);
    const media = uploadRes.body.data.media;

    const destRes = await request(app)
      .post('/api/v1/admin/destinations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Jaipur',
        shortDescription: 'Pink City of Rajasthan with historic palaces.',
        detailedDescription: 'Historic Rajput capital featuring Hawa Mahal, Amber Fort, and bazaars.',
        country: 'India',
        destinationType: 'CITY',
        coverImage: { publicId: media.publicId, altText: 'Hawa Mahal east facade' },
      });
    expect(destRes.status).toBe(201);
    const destId = destRes.body.data.destination.id;

    // Publish destination cleanly while media is non-rejected and attributed
    expect(
      (await request(app).patch(`/api/v1/admin/destinations/${destId}/publish`).set('Authorization', `Bearer ${adminToken}`)).status
    ).toBe(200);

    // Gallery omitted from list endpoint; cover present
    const pubList = await request(app).get('/api/v1/destinations');
    expect(pubList.status).toBe(200);
    expect(pubList.body.data.items[0].coverImage.url).toBe(media.url);
    expect(pubList.body.data.items[0].gallery).toEqual([]);

    // Admin inspects & verifies media, then tests rejection hiding
    const listMediaRes = await request(app)
      .get('/api/v1/admin/media')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listMediaRes.status).toBe(200);
    expect(listMediaRes.body.data.items.length).toBe(1);

    // Rejection requires reason
    const rejectNoReason = await request(app)
      .patch(`/api/v1/admin/media/${media.assetId}/moderate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ verificationStatus: 'REJECTED' });
    expect(rejectNoReason.status).toBe(400);

    const rejectRes = await request(app)
      .patch(`/api/v1/admin/media/${media.assetId}/moderate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ verificationStatus: 'REJECTED', moderationReason: 'Wrong location pictured' });
    expect(rejectRes.status).toBe(200);

    // Public detail now hides rejected coverImage!
    const detailAfterReject = await request(app).get(`/api/v1/destinations/${destRes.body.data.destination.slug}`);
    expect(detailAfterReject.status).toBe(200);
    expect(detailAfterReject.body.data.destination.coverImage).toBeNull();

    // Draft destination or attraction with rejected media is blocked from publishing
    const draftDest = await Destination.create({
      name: 'Blocked Draft Place',
      slug: 'blocked-draft-place',
      shortDescription: 'Testing media gate before publishing.',
      detailedDescription: 'Destination referencing rejected media must be blocked on publish.',
      country: 'India',
      destinationType: 'CITY',
      coverImage: {
        assetId: media.assetId,
        publicId: media.publicId,
        url: media.url,
        altText: 'Rejected image',
        verificationStatus: 'REJECTED',
      },
      status: DESTINATION_STATUSES.DRAFT,
      createdBy: admin._id,
      updatedBy: admin._id,
    });
    const blockedPubRes = await request(app)
      .patch(`/api/v1/admin/destinations/${draftDest._id}/publish`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(blockedPubRes.status).toBe(400);
    expect(blockedPubRes.body.error.code).toBe('MEDIA_VALIDATION_FAILED');

    // Verify Audit captures both missing and broken assets honestly
    await Attraction.create({
      name: 'Amber Fort',
      slug: 'amber-fort-audit',
      destinationId: destId,
      shortDescription: 'Hilltop fort overlooking Maota Lake.',
      description: 'Rajput fortress complex north of Jaipur with mirror halls.',
      category: 'HISTORICAL',
      publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
      imageAssets: [
        {
          publicId: 'curated/missing-file',
          url: '/images/curated/does-not-exist-404.jpg',
          altText: 'Broken image test',
          sourceType: 'CURATED_PHOTOGRAPH',
          verificationStatus: 'UNVERIFIED',
        },
      ],
    });

    const audit = await runImageQualityAudit();
    expect(audit.summary.destinations.total).toBe(1);
    expect(audit.summary.brokenImagesCount).toBe(1);
    expect(audit.attractionRows[0].brokenStatus).toContain('BROKEN');
    expect(audit.attractionRows[0].geographicReviewStatus).toBe('MANUAL_REVIEW_REQUIRED');
  });
});
