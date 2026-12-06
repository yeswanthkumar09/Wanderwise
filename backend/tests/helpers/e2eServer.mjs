import fs from 'node:fs';
import argon2 from 'argon2';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { resetEnvCache } from '../../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../../src/database/connection.js';
import { createApp } from '../../src/app.js';
import { authenticate, requireVerifiedSeller } from '../../src/middleware/auth.middleware.js';
import { Destination, DESTINATION_STATUSES } from '../../src/modules/destinations/destination.model.js';
import {
  LISTING_STATUSES,
  MarketplaceListing,
} from '../../src/modules/marketplace/marketplaceListing.model.js';
import { SellerProfile } from '../../src/modules/sellers/sellerProfile.model.js';
import {
  SELLER_APPLICATION_STATUSES,
  USER_ROLES,
  User,
} from '../../src/modules/users/user.model.js';

const LOCAL_MONGOD = 'C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe';

let mongoServer;
let httpServer;

async function start() {
  const systemBinary = fs.existsSync(LOCAL_MONGOD) ? LOCAL_MONGOD : undefined;
  mongoServer = await MongoMemoryServer.create({
    binary: systemBinary ? { systemBinary } : undefined,
  });
  const uri = mongoServer.getUri('wanderwise_e2e');

  process.env.NODE_ENV = 'test';
  process.env.PORT = '5058';
  process.env.MONGODB_URI = uri;
  process.env.FRONTEND_URL = 'http://localhost:5178';
  process.env.JWT_ACCESS_SECRET = 'e2e_access_secret_key_minimum_32_characters_long';
  process.env.JWT_REFRESH_SECRET = 'e2e_refresh_secret_key_minimum_32_characters_long';
  process.env.ACCESS_TOKEN_EXPIRY = '15m';
  process.env.REFRESH_TOKEN_EXPIRY = '7d';
  process.env.JWT_ISSUER = 'wanderwise-api';
  process.env.JWT_AUDIENCE = 'wanderwise-client';
  process.env.EMAIL_TRANSPORT_MODE = 'mock';
  process.env.CLOUDINARY_MODE = 'mock';
  process.env.AI_PROVIDER = 'mock';
  process.env.WEATHER_PROVIDER_MODE = 'mock';
  process.env.LOG_LEVEL = 'warn';
  resetEnvCache();

  await connectDatabase(uri);

  const passwordHash = await argon2.hash('WanderWise123', { type: argon2.argon2id });

  const admin = await User.create({
    name: 'E2E Admin',
    email: 'admin@e2e.test',
    normalizedEmail: 'admin@e2e.test',
    passwordHash,
    role: USER_ROLES.ADMIN,
    emailVerified: true,
    emailVerifiedAt: new Date(),
  });

  await User.create({
    name: 'E2E Customer',
    email: 'customer@e2e.test',
    normalizedEmail: 'customer@e2e.test',
    passwordHash,
    role: USER_ROLES.CUSTOMER,
    emailVerified: true,
    emailVerifiedAt: new Date(),
  });

  await User.create({
    name: 'Seller desktop-chrome',
    email: 'seller-desktop-chrome@e2e.test',
    normalizedEmail: 'seller-desktop-chrome@e2e.test',
    passwordHash,
    role: USER_ROLES.SELLER,
    sellerApplicationStatus: SELLER_APPLICATION_STATUSES.PENDING_VERIFICATION,
    emailVerified: true,
    emailVerifiedAt: new Date(),
  });

  await User.create({
    name: 'Seller mobile-chrome',
    email: 'seller-mobile-chrome@e2e.test',
    normalizedEmail: 'seller-mobile-chrome@e2e.test',
    passwordHash,
    role: USER_ROLES.SELLER,
    sellerApplicationStatus: SELLER_APPLICATION_STATUSES.PENDING_VERIFICATION,
    emailVerified: true,
    emailVerifiedAt: new Date(),
  });

  await User.create({
    name: 'Phase3 Seller desktop-chrome',
    email: 'seller3-desktop-chrome@e2e.test',
    normalizedEmail: 'seller3-desktop-chrome@e2e.test',
    passwordHash,
    role: USER_ROLES.SELLER,
    sellerApplicationStatus: SELLER_APPLICATION_STATUSES.PENDING_VERIFICATION,
    emailVerified: true,
    emailVerifiedAt: new Date(),
  });

  await User.create({
    name: 'Phase3 Seller mobile-chrome',
    email: 'seller3-mobile-chrome@e2e.test',
    normalizedEmail: 'seller3-mobile-chrome@e2e.test',
    passwordHash,
    role: USER_ROLES.SELLER,
    sellerApplicationStatus: SELLER_APPLICATION_STATUSES.PENDING_VERIFICATION,
    emailVerified: true,
    emailVerifiedAt: new Date(),
  });

  const kyotoDest = await Destination.create({
    name: 'Kyoto E2E',
    slug: 'kyoto-e2e',
    shortDescription: 'Historic temples, cedar paths, and seasonal cultural districts.',
    detailedDescription:
      'Kyoto E2E test record containing verified location coordinates and indicative budget metadata.',
    country: 'Japan',
    stateProvince: 'Kyoto Prefecture',
    cityLocality: 'Kyoto',
    destinationType: 'CULTURAL_SITE',
    categories: ['CULTURE', 'HERITAGE'],
    bestTimeToVisit: ['SPRING', 'AUTUMN'],
    latitude: 35.0116,
    longitude: 135.7681,
    indicativeBudget: { minPerDay: 95, maxPerDay: 210, currency: 'USD', isEstimate: true },
    typicalDurationDays: { min: 3, max: 5 },
    knownAttractions: [
      { name: 'Fushimi Inari', summary: 'Hillside shrine trail', category: 'HERITAGE' },
    ],
    travelTips: ['Visit early in the morning.'],
    status: DESTINATION_STATUSES.PUBLISHED,
    featured: true,
    provenance: {
      classification: 'TEST_FIXTURE',
      sourceName: 'E2E Isolated Fixture',
      lastReviewedAt: new Date(),
    },
    createdBy: admin._id,
    updatedBy: admin._id,
    publishedBy: admin._id,
    publishedAt: new Date(),
  });

  await User.create({
    name: 'E2E Collaborator',
    email: 'collaborator@e2e.test',
    normalizedEmail: 'collaborator@e2e.test',
    passwordHash,
    role: USER_ROLES.CUSTOMER,
    emailVerified: true,
    emailVerifiedAt: new Date(),
  });

  await User.create({
    name: 'E2E Viewer',
    email: 'viewer@e2e.test',
    normalizedEmail: 'viewer@e2e.test',
    passwordHash,
    role: USER_ROLES.CUSTOMER,
    emailVerified: true,
    emailVerifiedAt: new Date(),
  });

  const verifiedSeller = await User.create({
    name: 'E2E Verified Seller',
    email: 'verified-seller@e2e.test',
    normalizedEmail: 'verified-seller@e2e.test',
    passwordHash,
    role: USER_ROLES.SELLER,
    sellerApplicationStatus: SELLER_APPLICATION_STATUSES.VERIFIED,
    emailVerified: true,
    emailVerifiedAt: new Date(),
  });

  const verifiedSellerProfile = await SellerProfile.create({
    userId: verifiedSeller._id,
    businessName: 'Kyoto Cultural Walks E2E',
    businessDescription: 'Licensed Kyoto walking guides for E2E trip integration.',
    businessType: 'TOUR_OPERATOR',
    contactEmail: verifiedSeller.email,
    contactPhone: '+81-75-111-2222',
    businessAddress: '100 Gion',
    country: 'Japan',
    city: 'Kyoto',
    verificationStatus: 'VERIFIED',
  });

  await MarketplaceListing.create({
    sellerId: verifiedSeller._id,
    sellerProfileId: verifiedSellerProfile._id,
    title: 'Kyoto Tea & Garden Walk E2E',
    slug: 'kyoto-tea-garden-walk-e2e',
    shortDescription: 'Guided morning tea and bamboo walk in Arashiyama.',
    detailedDescription:
      'Small-group guided cultural walk covering Arashiyama gardens and tea traditions.',
    category: 'GUIDED_TOURS',
    serviceLocation: {
      country: 'Japan',
      city: 'Kyoto',
      meetingPoint: 'Saga-Arashiyama Station',
    },
    destinationId: kyotoDest._id,
    pricing: {
      amount: 85,
      currency: 'USD',
      unit: 'PER_PERSON',
      pricingType: 'ESTIMATED',
    },
    status: LISTING_STATUSES.PUBLISHED,
    publishedAt: new Date(),
  });

  const app = createApp({
    rateLimiters: { loginMax: 200, registerMax: 200, verificationMax: 200 },
    registerTestRoutes(expressApp) {
      expressApp.get(
        '/api/v1/e2e/verified-seller-check',
        authenticate,
        requireVerifiedSeller,
        (_req, res) => res.status(200).json({ success: true, verified: true })
      );
      expressApp.post('/api/v1/e2e/shutdown', (_req, res) => {
        res.status(200).json({ success: true, shuttingDown: true });
        setImmediate(shutdown);
      });
    },
  });

  httpServer = app.listen(5058, () => {
    console.log('E2E backend ready on http://localhost:5058');
  });
}

async function shutdown() {
  if (httpServer) {
    httpServer.closeAllConnections?.();
    await new Promise((resolve) => httpServer.close(resolve));
  }
  await disconnectDatabase();
  if (mongoServer) {
    await mongoServer.stop();
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
