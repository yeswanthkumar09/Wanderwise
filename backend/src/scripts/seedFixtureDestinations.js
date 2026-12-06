/**
 * Explicit development fixture script for local testing only.
 * Records are tagged with provenance.classification = 'TEST_FIXTURE'
 * and are never executed automatically in production.
 */
import { getEnv } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../database/connection.js';
import { Destination, DESTINATION_STATUSES } from '../modules/destinations/destination.model.js';
import { buildDestinationSearchTokens } from '../modules/destinations/destination.search.js';
import { USER_ROLES, User } from '../modules/users/user.model.js';
import { logger } from '../utils/logger.js';

const FIXTURE_DESTINATIONS = [
  {
    name: 'Kyoto',
    slug: 'kyoto-japan',
    shortDescription:
      'Historic cultural capital of Japan known for preserved wooden temples, cedar forests, and seasonal gardens.',
    detailedDescription:
      'Kyoto combines centuries-old shrines, walkable historic districts such as Higashiyama and Arashiyama, and easy regional rail connections across Kansai. Travel conditions vary markedly across spring blossom and autumn foliage seasons.',
    country: 'Japan',
    stateProvince: 'Kyoto Prefecture',
    cityLocality: 'Kyoto',
    destinationType: 'CULTURAL_SITE',
    categories: ['CULTURE', 'HERITAGE', 'CULINARY'],
    languages: ['Japanese'],
    bestTimeToVisit: ['SPRING', 'AUTUMN'],
    timeZone: 'Asia/Tokyo',
    latitude: 35.0116,
    longitude: 135.7681,
    regionDescription: 'Kansai basin surrounded by wooded hills on three sides.',
    indicativeBudget: {
      minPerDay: 90,
      maxPerDay: 220,
      currency: 'USD',
      isEstimate: true,
      basisNote: 'Fixture estimate covering transit, mid-range lodging, and temple entry.',
    },
    typicalDurationDays: { min: 3, max: 5 },
    knownAttractions: [
      { name: 'Fushimi Inari Taisha', summary: 'Hillside shrine with vermilion torii trails.', category: 'HERITAGE' },
      { name: 'Arashiyama Bamboo Grove', summary: 'Scenic walking path in western Kyoto.', category: 'NATURE' },
    ],
    travelTips: [
      'Visit major hillside shrines early in the morning to avoid midday crowds.',
      'Use ICOCA/Suica transit cards for buses and subways.',
    ],
    accessibilityInfo: {
      summary: 'Urban subway stations are mostly elevator-equipped; historic temple steps vary.',
      mobilityNotes: 'Check individual temple grounds for gravel paths and stairs.',
    },
    climateInfo: {
      summary: 'Humid subtropical climate with warm summers and crisp autumns.',
      seasonalNotes: 'Spring (March–April) and Autumn (November) offer mild walking temperatures.',
      verified: false,
    },
    featured: true,
    status: DESTINATION_STATUSES.PUBLISHED,
    provenance: {
      classification: 'TEST_FIXTURE',
      sourceName: 'Phase 2 Development Fixture Dataset',
      notes: 'Explicitly marked fixture record for local discovery testing.',
      lastReviewedAt: new Date(),
    },
  },
  {
    name: 'Banff National Park',
    slug: 'banff-national-park-canada',
    shortDescription:
      'Glacial valleys, turquoise alpine lakes, and rugged Rocky Mountain trails in Alberta.',
    detailedDescription:
      'Established in 1885, Banff spans high-elevation passes, wildlife corridors, and walkable alpine townsites. Trail access and lake thaw schedules depend strongly on snowpack and seasonal shuttle windows.',
    country: 'Canada',
    stateProvince: 'Alberta',
    cityLocality: 'Banff',
    destinationType: 'NATURE_RESERVE',
    categories: ['NATURE', 'ALPINE', 'ADVENTURE', 'WILDLIFE'],
    languages: ['English', 'French'],
    bestTimeToVisit: ['SUMMER', 'EARLY_AUTUMN'],
    timeZone: 'America/Edmonton',
    latitude: 51.4968,
    longitude: -115.9281,
    regionDescription: 'Canadian Rockies along the Continental Divide.',
    indicativeBudget: {
      minPerDay: 140,
      maxPerDay: 320,
      currency: 'USD',
      isEstimate: true,
      basisNote: 'Fixture estimate reflecting national park lodging and shuttle passes.',
    },
    typicalDurationDays: { min: 3, max: 6 },
    knownAttractions: [
      { name: 'Lake Louise', summary: 'Glacial lake framed by Mount Victoria.', category: 'ALPINE' },
      { name: 'Johnston Canyon', summary: 'Catwalk canyon trail passing waterfalls.', category: 'NATURE' },
    ],
    travelTips: ['Reserve Parks Canada shuttle seats well ahead of summer visits.'],
    featured: true,
    status: DESTINATION_STATUSES.PUBLISHED,
    provenance: {
      classification: 'TEST_FIXTURE',
      sourceName: 'Phase 2 Development Fixture Dataset',
      notes: 'Explicitly marked fixture record for local discovery testing.',
      lastReviewedAt: new Date(),
    },
  },
];

async function runSeed() {
  const env = getEnv();
  if (env.isProduction) {
    throw new Error('Fixture seed script must never be run in production');
  }

  await connectDatabase(env.mongodbUri);
  const admin = await User.findOne({ role: USER_ROLES.ADMIN });
  if (!admin) {
    throw new Error('Create at least one ADMIN user before running fixture seed');
  }

  for (const item of FIXTURE_DESTINATIONS) {
    const searchTokens = buildDestinationSearchTokens(item);
    const location =
      typeof item.latitude === 'number' && typeof item.longitude === 'number'
        ? { type: 'Point', coordinates: [item.longitude, item.latitude] }
        : undefined;

    await Destination.updateOne(
      { slug: item.slug },
      {
        $setOnInsert: {
          ...item,
          ...(location ? { location } : {}),
          searchTokens,
          createdBy: admin._id,
          updatedBy: admin._id,
          publishedBy: admin._id,
          publishedAt: new Date(),
        },
      },
      { upsert: true, __allowControlledSearchTokenWrite: 'SEED_UPSERT' }
    );
  }

  logger.info({ count: FIXTURE_DESTINATIONS.length }, 'Fixture destinations seeded');
  await disconnectDatabase();
}

runSeed().catch((err) => {
  logger.error({ errMessage: err.message }, 'Fixture seed failed');
  process.exit(1);
});
