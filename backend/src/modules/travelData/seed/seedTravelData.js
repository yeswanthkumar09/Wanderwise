import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getEnv } from '../../../config/env.js';
import { connectDatabase, disconnectDatabase } from '../../../database/connection.js';
import { logger } from '../../../utils/logger.js';
import { syncDefaultKnowledgeBase } from '../../ai/ai.retrieval.service.js';
import { Destination, DESTINATION_STATUSES } from '../../destinations/destination.model.js';
import { buildDestinationSearchTokens } from '../../destinations/destination.search.js';
import { MediaAsset } from '../../destinations/mediaAsset.model.js';
import { USER_ROLES, User } from '../../users/user.model.js';
import { Activity } from '../models/activity.model.js';
import { Attraction } from '../models/attraction.model.js';
import { DestinationBudget } from '../models/destinationBudget.model.js';
import { KNOWLEDGE_PUBLICATION_STATUSES } from '../models/provenance.schema.js';
import { SampleItinerary } from '../models/sampleItinerary.model.js';
import { TravelGuide } from '../models/travelGuide.model.js';
import { SEED_ACTIVITIES } from './activities/activities.data.js';
import { INDIA_ATTRACTIONS } from './attractions/indiaAttractions.data.js';
import { INDIA_BUDGETS } from './budgets/indiaBudgets.data.js';
import { INDIA_DESTINATIONS } from './destinations/indiaDestinations.data.js';
import { INDIA_GUIDES } from './guides/indiaGuides.data.js';
import { INDIA_ITINERARIES } from './itineraries/indiaItineraries.data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST_PATH = path.join(__dirname, 'media', 'curatedMediaManifest.json');

function loadMediaManifest() {
  try {
    return JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  } catch {
    return { destinations: {}, attractions: {}, existingAssets: {} };
  }
}

function initStats() {
  return { created: 0, updated: 0, skipped: 0, failed: 0 };
}

async function ensureCuratedMediaAsset(item, { actorId, destinationId = null, attractionId = null, folder = 'curated', summaryStats }) {
  if (!item?.publicId || !item?.url) return null;

  const existing = await MediaAsset.findOne({ publicId: item.publicId }).lean();
  if (existing) {
    if (
      (destinationId && !existing.destinationId) ||
      (attractionId && !existing.attractionId)
    ) {
      await MediaAsset.updateOne(
        { _id: existing._id },
        {
          $set: {
            ...(destinationId && !existing.destinationId ? { destinationId } : {}),
            ...(attractionId && !existing.attractionId ? { attractionId } : {}),
          },
        }
      );
    }
    summaryStats.skipped += 1;
    return {
      assetId: existing._id,
      publicId: existing.publicId,
      url: existing.url,
      altText: existing.altText || item.altText || '',
      caption: existing.caption || item.caption || '',
      sourceType: existing.sourceType || item.sourceType || 'CURATED_PHOTOGRAPH',
      attribution: existing.attribution || item.attribution || '',
      license: existing.license || item.license || '',
      verificationStatus: existing.verificationStatus || item.verificationStatus || 'NEEDS_REVIEW',
      order: item.order ?? 0,
    };
  }

  const created = await MediaAsset.create({
    publicId: item.publicId,
    url: item.url,
    folder,
    mimeType: item.mimeType || 'image/jpeg',
    bytes: Number(item.bytes || 50000),
    provider: 'local',
    visibility: 'PUBLIC',
    altText: item.altText || '',
    caption: item.caption || '',
    sourceType: item.sourceType || 'CURATED_PHOTOGRAPH',
    sourceUrl: item.sourceUrl || '',
    attribution: item.attribution || '',
    license: item.license || '',
    destinationId,
    attractionId,
    verificationStatus: item.verificationStatus || 'NEEDS_REVIEW',
    verifiedBy: item.verificationStatus === 'VERIFIED' ? actorId : null,
    verifiedAt: item.verificationStatus === 'VERIFIED' ? new Date() : null,
    uploadedBy: actorId,
  });

  summaryStats.created += 1;
  return {
    assetId: created._id,
    publicId: created.publicId,
    url: created.url,
    altText: created.altText || '',
    caption: created.caption || '',
    sourceType: created.sourceType,
    attribution: created.attribution || '',
    license: created.license || '',
    verificationStatus: created.verificationStatus,
    order: item.order ?? 0,
  };
}

function orderVerifiedFirst(items = []) {
  return [...items].sort((a, b) => {
    const aScore = a.verificationStatus === 'VERIFIED' ? 0 : 1;
    const bScore = b.verificationStatus === 'VERIFIED' ? 0 : 1;
    if (aScore !== bScore) return aScore - bScore;
    return (a.order ?? 0) - (b.order ?? 0);
  });
}

export async function runTravelDataSeed({
  adminId,
  publish = true,
  backfillMissingMedia = false,
  syncKnowledge = true,
} = {}) {
  const manifest = loadMediaManifest();
  const summary = {
    activities: initStats(),
    destinations: initStats(),
    attractions: initStats(),
    guides: initStats(),
    budgets: initStats(),
    itineraries: initStats(),
    mediaAssets: initStats(),
  };

  let actorId = adminId;
  if (!actorId) {
    const admin = await User.findOne({ role: USER_ROLES.ADMIN }).select('_id').lean();
    if (!admin) {
      throw new Error('At least one ADMIN user must exist before running travel data seed');
    }
    actorId = admin._id;
  }

  const now = new Date();
  const destStatus = publish ? DESTINATION_STATUSES.PUBLISHED : DESTINATION_STATUSES.DRAFT;
  const knowledgeStatus = publish
    ? KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED
    : KNOWLEDGE_PUBLICATION_STATUSES.DRAFT;

  // 1. Seed controlled Activity taxonomy (preserves existing admin-edited records)
  for (const act of SEED_ACTIVITIES) {
    try {
      const res = await Activity.updateOne(
        { key: act.key },
        {
          $setOnInsert: {
            ...act,
            isActive: true,
            createdBy: actorId,
            updatedBy: actorId,
          },
        },
        { upsert: true }
      );
      if (res.upsertedCount > 0) summary.activities.created += 1;
      else summary.activities.skipped += 1;
    } catch {
      summary.activities.failed += 1;
    }
  }

  // 2. Seed India-first Destinations & curated imagery (preserves existing admin-edited records)
  const slugToDestId = new Map();
  const destEmbeddedMediaBySlug = new Map();

  for (const item of INDIA_DESTINATIONS) {
    try {
      const existing = await Destination.findOne({ slug: item.slug });
      const rawManifestMedia = orderVerifiedFirst(manifest.destinations?.[item.slug] || []);

      if (existing) {
        slugToDestId.set(item.slug, existing._id);
        const embeddedList = [];
        for (let idx = 0; idx < rawManifestMedia.length; idx += 1) {
          const emb = await ensureCuratedMediaAsset(rawManifestMedia[idx], {
            actorId,
            destinationId: existing._id,
            folder: 'curated/destinations',
            summaryStats: summary.mediaAssets,
          });
          if (emb) embeddedList.push({ ...emb, order: idx });
        }
        destEmbeddedMediaBySlug.set(item.slug, embeddedList);

        if (
          backfillMissingMedia &&
          embeddedList.length > 0 &&
          !existing.coverImage?.url &&
          (!existing.gallery || existing.gallery.length === 0)
        ) {
          existing.coverImage = { ...embeddedList[0], order: 0 };
          existing.gallery = embeddedList;
          await existing.save();
          summary.destinations.updated += 1;
        } else {
          summary.destinations.skipped += 1;
        }
        continue;
      }

      const searchTokens = buildDestinationSearchTokens(item);
      const location =
        typeof item.latitude === 'number' && typeof item.longitude === 'number'
          ? { type: 'Point', coordinates: [item.longitude, item.latitude] }
          : undefined;

      const created = await Destination.create({
        ...item,
        ...(location ? { location } : {}),
        searchTokens,
        status: destStatus,
        publishedBy: publish ? actorId : null,
        publishedAt: publish ? now : null,
        createdBy: actorId,
        updatedBy: actorId,
        provenance: {
          classification: 'EXTERNALLY_SOURCED',
          sourceName: 'Wanderwise India-First Curated Dataset',
          notes: 'Seeded baseline record; requires editorial verification.',
          lastReviewedAt: null,
        },
      });

      const embeddedList = [];
      for (let idx = 0; idx < rawManifestMedia.length; idx += 1) {
        const emb = await ensureCuratedMediaAsset(rawManifestMedia[idx], {
          actorId,
          destinationId: created._id,
          folder: 'curated/destinations',
          summaryStats: summary.mediaAssets,
        });
        if (emb) embeddedList.push({ ...emb, order: idx });
      }
      destEmbeddedMediaBySlug.set(item.slug, embeddedList);

      if (embeddedList.length > 0) {
        created.coverImage = { ...embeddedList[0], order: 0 };
        created.gallery = embeddedList;
        await created.save();
      }

      slugToDestId.set(item.slug, created._id);
      summary.destinations.created += 1;
    } catch {
      summary.destinations.failed += 1;
    }
  }

  // Register any existing approved project media assets (e.g. Kyoto / Manali) cleanly in MediaAsset
  if (backfillMissingMedia && manifest.existingAssets) {
    for (const [slug, assetSpec] of Object.entries(manifest.existingAssets)) {
      const doc = await Destination.findOne({ slug });
      if (!doc) continue;
      const emb = await ensureCuratedMediaAsset(assetSpec, {
        actorId,
        destinationId: doc._id,
        folder: 'demo',
        summaryStats: summary.mediaAssets,
      });
      if (emb && (!doc.coverImage?.assetId || !doc.coverImage?.sourceType)) {
        doc.coverImage = { ...emb, order: 0 };
        await doc.save();
      }
    }
  }

  // 3. Seed Attractions & attraction-specific curated imagery
  const attrEmbeddedMediaBySlug = new Map();
  for (const attr of INDIA_ATTRACTIONS) {
    try {
      const destinationId = slugToDestId.get(attr.destinationSlug);
      if (!destinationId) {
        summary.attractions.failed += 1;
        continue;
      }

      const existingAttr = await Attraction.findOne({ slug: attr.slug });
      const rawAttrMedia = orderVerifiedFirst(manifest.attractions?.[attr.slug] || []);

      if (existingAttr) {
        const embeddedAttrMedia = [];
        for (let idx = 0; idx < rawAttrMedia.length; idx += 1) {
          const emb = await ensureCuratedMediaAsset(rawAttrMedia[idx], {
            actorId,
            destinationId,
            attractionId: existingAttr._id,
            folder: 'curated/attractions',
            summaryStats: summary.mediaAssets,
          });
          if (emb) embeddedAttrMedia.push({ ...emb, order: idx });
        }
        attrEmbeddedMediaBySlug.set(attr.slug, embeddedAttrMedia);

        if (
          backfillMissingMedia &&
          embeddedAttrMedia.length > 0 &&
          (!existingAttr.imageAssets || existingAttr.imageAssets.length === 0)
        ) {
          existingAttr.imageAssets = embeddedAttrMedia;
          await existingAttr.save();
          summary.attractions.updated += 1;
        } else {
          summary.attractions.skipped += 1;
        }
        continue;
      }

      const rest = { ...attr };
      delete rest.destinationSlug;
      const createdAttr = await Attraction.create({
        ...rest,
        destinationId,
        publicationStatus: knowledgeStatus,
        publishedBy: publish ? actorId : null,
        publishedAt: publish ? now : null,
        createdBy: actorId,
        updatedBy: actorId,
        sourceMetadata: {
          sourceType: 'CURATED',
          sourceName: 'Wanderwise India-First Curated Dataset',
          verificationStatus: 'UNVERIFIED',
        },
      });

      const embeddedAttrMedia = [];
      for (let idx = 0; idx < rawAttrMedia.length; idx += 1) {
        const emb = await ensureCuratedMediaAsset(rawAttrMedia[idx], {
          actorId,
          destinationId,
          attractionId: createdAttr._id,
          folder: 'curated/attractions',
          summaryStats: summary.mediaAssets,
        });
        if (emb) embeddedAttrMedia.push({ ...emb, order: idx });
      }
      attrEmbeddedMediaBySlug.set(attr.slug, embeddedAttrMedia);

      if (embeddedAttrMedia.length > 0) {
        createdAttr.imageAssets = embeddedAttrMedia;
        await createdAttr.save();
      }
      summary.attractions.created += 1;
    } catch {
      summary.attractions.failed += 1;
    }
  }

  // 4. Seed Travel Guides with matching destination visual sections
  for (const guide of INDIA_GUIDES) {
    try {
      const destinationId = slugToDestId.get(guide.destinationSlug);
      if (!destinationId) {
        summary.guides.failed += 1;
        continue;
      }
      const destMedia = destEmbeddedMediaBySlug.get(guide.destinationSlug) || [];
      const guideCover = destMedia[1] || destMedia[0] || null;
      const existingGuide = await TravelGuide.findOne({ slug: guide.slug });
      if (existingGuide) {
        if (backfillMissingMedia && guideCover && !existingGuide.coverImage?.url) {
          existingGuide.coverImage = guideCover;
          await existingGuide.save();
          summary.guides.updated += 1;
        } else {
          summary.guides.skipped += 1;
        }
        continue;
      }

      const rest = { ...guide };
      delete rest.destinationSlug;
      await TravelGuide.create({
        ...rest,
        destinationId,
        ...(guideCover ? { coverImage: guideCover } : {}),
        publicationStatus: knowledgeStatus,
        publishedAt: publish ? now : null,
        authorId: actorId,
        sourceMetadata: {
          sourceType: 'CURATED',
          sourceName: 'Wanderwise India-First Curated Dataset',
          verificationStatus: 'UNVERIFIED',
        },
      });
      summary.guides.created += 1;
    } catch {
      summary.guides.failed += 1;
    }
  }

  // 5. Seed Indicative Destination Budgets
  for (const budget of INDIA_BUDGETS) {
    try {
      const destinationId = slugToDestId.get(budget.destinationSlug);
      if (!destinationId) {
        summary.budgets.failed += 1;
        continue;
      }
      const rest = { ...budget };
      delete rest.destinationSlug;
      const res = await DestinationBudget.updateOne(
        { destinationId, budgetLevel: budget.budgetLevel, travelerType: budget.travelerType },
        {
          $setOnInsert: {
            ...rest,
            destinationId,
            isEstimate: true,
            publicationStatus: knowledgeStatus,
            publishedAt: publish ? now : null,
            createdBy: actorId,
            updatedBy: actorId,
            sourceMetadata: {
              sourceType: 'CURATED',
              sourceName: 'Wanderwise Indicative Planning Baseline',
              verificationStatus: 'UNVERIFIED',
            },
          },
        },
        { upsert: true }
      );
      if (res.upsertedCount > 0) summary.budgets.created += 1;
      else summary.budgets.skipped += 1;
    } catch {
      summary.budgets.failed += 1;
    }
  }

  // 6. Seed Sample Itineraries with accurately matched day & cover imagery
  const itineraryDayImageLookup = {
    'jaipur-3-day-heritage-circuit': {
      1: () => attrEmbeddedMediaBySlug.get('jantar-mantar-jaipur')?.[0] || destEmbeddedMediaBySlug.get('jaipur-rajasthan')?.[0],
      2: () => attrEmbeddedMediaBySlug.get('amber-fort-jaipur')?.[0] || destEmbeddedMediaBySlug.get('jaipur-rajasthan')?.[1],
      3: () => destEmbeddedMediaBySlug.get('jaipur-rajasthan')?.[2] || destEmbeddedMediaBySlug.get('jaipur-rajasthan')?.[0],
    },
    'munnar-3-day-tea-shola-circuit': {
      1: () => destEmbeddedMediaBySlug.get('munnar-kerala')?.[0],
      2: () => attrEmbeddedMediaBySlug.get('eravikulam-national-park-munnar')?.[0],
      3: () => destEmbeddedMediaBySlug.get('munnar-kerala')?.[1],
    },
    'ladakh-6-day-acclimatization-loop': {
      1: () => destEmbeddedMediaBySlug.get('leh-ladakh-india')?.[1],
      2: () => attrEmbeddedMediaBySlug.get('thiksey-monastery-ladakh')?.[0],
      4: () => destEmbeddedMediaBySlug.get('leh-ladakh-india')?.[0],
    },
  };

  for (const itin of INDIA_ITINERARIES) {
    try {
      const destinationId = slugToDestId.get(itin.destinationSlug);
      if (!destinationId) {
        summary.itineraries.failed += 1;
        continue;
      }
      const dayResolvers = itineraryDayImageLookup[itin.slug] || {};
      const destMedia = destEmbeddedMediaBySlug.get(itin.destinationSlug) || [];
      const enrichedDays = (itin.days || []).map((d) => {
        const resolver = dayResolvers[d.dayNumber];
        const img = resolver ? resolver() : null;
        return img ? { ...d, image: img } : d;
      });
      const itinCover = destMedia[0] || null;

      const existingItin = await SampleItinerary.findOne({ slug: itin.slug });
      if (existingItin) {
        if (backfillMissingMedia && (!existingItin.coverImage?.url || !existingItin.days?.some((d) => d.image?.url))) {
          if (itinCover && !existingItin.coverImage?.url) existingItin.coverImage = itinCover;
          existingItin.days = enrichedDays;
          await existingItin.save();
          summary.itineraries.updated += 1;
        } else {
          summary.itineraries.skipped += 1;
        }
        continue;
      }

      const rest = { ...itin };
      delete rest.destinationSlug;
      await SampleItinerary.create({
        ...rest,
        destinationId,
        ...(itinCover ? { coverImage: itinCover } : {}),
        days: enrichedDays,
        publicationStatus: knowledgeStatus,
        publishedAt: publish ? now : null,
        createdBy: actorId,
        updatedBy: actorId,
        sourceMetadata: {
          sourceType: 'CURATED',
          sourceName: 'Wanderwise India-First Curated Dataset',
          verificationStatus: 'UNVERIFIED',
        },
      });
      summary.itineraries.created += 1;
    } catch {
      summary.itineraries.failed += 1;
    }
  }

  if (publish && syncKnowledge) {
    summary.ragSync = await syncDefaultKnowledgeBase();
  }

  return summary;
}

const isCli =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isCli) {
  (async () => {
    const env = getEnv();
    if (env.isProduction) {
      throw new Error('Travel data seed script must not run automatically in production');
    }
    await connectDatabase(env.mongodbUri);
    const report = await runTravelDataSeed({ publish: true, backfillMissingMedia: true });
    logger.info({ report }, 'India-first travel data seed completed');
    await disconnectDatabase();
  })().catch((err) => {
    logger.error({ errMessage: err.message }, 'Travel data seed failed');
    process.exit(1);
  });
}
