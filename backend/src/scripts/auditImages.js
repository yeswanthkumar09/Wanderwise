/* eslint-disable no-console */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getEnv } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../database/connection.js';
import { Destination, DESTINATION_STATUSES } from '../modules/destinations/destination.model.js';
import { MediaAsset } from '../modules/destinations/mediaAsset.model.js';
import { MarketplaceListing, LISTING_STATUSES } from '../modules/marketplace/marketplaceListing.model.js';
import { Attraction } from '../modules/travelData/models/attraction.model.js';
import { KNOWLEDGE_PUBLICATION_STATUSES } from '../modules/travelData/models/provenance.schema.js';
import { getPublicMediaDir } from '../services/media.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');
const FRONTEND_PUBLIC_DIR = path.join(REPO_ROOT, 'frontend', 'public');

async function checkAssetAccessibility(url) {
  if (!url) return { ok: false, reason: 'EMPTY_URL' };
  const str = String(url).trim();
  if (str.startsWith('/images/')) {
    const target = path.resolve(FRONTEND_PUBLIC_DIR, str.replace(/^\//, ''));
    if (!target.startsWith(FRONTEND_PUBLIC_DIR)) return { ok: false, reason: 'INVALID_PATH' };
    try {
      const st = await fs.stat(target);
      return st.size > 0 ? { ok: true, reason: 'LOCAL_STATIC_OK' } : { ok: false, reason: 'EMPTY_FILE' };
    } catch {
      return { ok: false, reason: 'FILE_NOT_FOUND' };
    }
  }
  if (str.startsWith('/media/public/')) {
    const publicDir = path.resolve(getPublicMediaDir());
    const target = path.resolve(publicDir, str.replace(/^\/media\/public\//, ''));
    if (!target.startsWith(publicDir)) return { ok: false, reason: 'INVALID_PATH' };
    try {
      const st = await fs.stat(target);
      return st.size > 0 ? { ok: true, reason: 'LOCAL_MEDIA_OK' } : { ok: false, reason: 'EMPTY_FILE' };
    } catch {
      return { ok: false, reason: 'FILE_NOT_FOUND' };
    }
  }
  if (str.startsWith('data:image/')) {
    return { ok: true, reason: 'DATA_URI' };
  }
  if (/^https?:\/\//i.test(str)) {
    // External URL accessibility check does NOT confer verification status
    try {
      const res = await fetch(str, { method: 'HEAD' });
      return res.ok ? { ok: true, reason: `HTTP_${res.status}` } : { ok: false, reason: `HTTP_${res.status}` };
    } catch {
      return { ok: false, reason: 'NETWORK_ERROR' };
    }
  }
  return { ok: false, reason: 'UNSUPPORTED_URL_SCHEME' };
}

function summarizeRecordImages({ images, assetByPublicId, accessResults }) {
  const count = images.length;
  if (count === 0) {
    return {
      imageCount: 0,
      missingImageStatus: 'MISSING',
      sourceMetadataStatus: 'MISSING',
      attributionStatus: 'MISSING',
      verificationStatus: 'NO_MEDIA',
      brokenStatus: 'NO_MEDIA',
      geographicReviewStatus: 'MISSING_PHOTOGRAPH',
    };
  }

  let hasSourceMeta = true;
  let hasAttribution = true;
  let brokenCount = 0;
  let hasRejected = false;
  let hasNeedsReview = false;
  let hasUnverified = false;
  let hasAiGenerated = false;

  for (let i = 0; i < images.length; i += 1) {
    const img = images[i];
    const asset = img.publicId ? assetByPublicId.get(img.publicId) : null;
    const sourceType = asset?.sourceType || img.sourceType || '';
    const sourceUrl = asset?.sourceUrl || '';
    const attribution = asset?.attribution || img.attribution || '';
    const license = asset?.license || img.license || '';
    const verificationStatus = asset?.verificationStatus || img.verificationStatus || 'UNVERIFIED';

    if (sourceType === 'CURATED_PHOTOGRAPH') {
      if (!sourceUrl || !license) hasSourceMeta = false;
      if (!attribution) hasAttribution = false;
    } else if (sourceType === 'AI_GENERATED') {
      hasAiGenerated = true;
      if (!attribution) hasAttribution = false;
    } else if (!sourceType) {
      hasSourceMeta = false;
    }

    if (verificationStatus === 'REJECTED') hasRejected = true;
    else if (verificationStatus === 'NEEDS_REVIEW') hasNeedsReview = true;
    else if (verificationStatus === 'UNVERIFIED') hasUnverified = true;

    if (!accessResults[i]?.ok) {
      brokenCount += 1;
    }
  }

  const verificationStatus = hasRejected
    ? 'REJECTED'
    : hasNeedsReview
      ? 'NEEDS_REVIEW'
      : hasUnverified
        ? 'UNVERIFIED'
        : 'VERIFIED';

  const geographicReviewStatus = hasRejected
    ? 'REJECTED'
    : hasNeedsReview || hasUnverified
      ? 'MANUAL_REVIEW_REQUIRED'
      : hasAiGenerated
        ? 'AI_GENERATED_ILLUSTRATIVE'
        : 'VERIFIED';

  return {
    imageCount: count,
    missingImageStatus: 'PRESENT',
    sourceMetadataStatus: hasSourceMeta ? 'COMPLETE' : 'PARTIAL',
    attributionStatus: hasAttribution ? 'COMPLETE' : 'MISSING',
    verificationStatus,
    brokenStatus: brokenCount > 0 ? `BROKEN (${brokenCount})` : 'OK',
    brokenCount,
    geographicReviewStatus,
  };
}

/**
 * Audits published Destinations, Attractions, and Marketplace Listings for image quality and provenance.
 */
export async function runImageQualityAudit() {
  const [destinations, attractions, listings, allPublicAssets] = await Promise.all([
    Destination.find({ status: DESTINATION_STATUSES.PUBLISHED })
      .select('name slug country stateProvince cityLocality coverImage gallery')
      .sort({ name: 1 })
      .lean(),
    Attraction.find({ publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED })
      .select('name slug destinationId imageAssets')
      .sort({ name: 1 })
      .lean(),
    MarketplaceListing.find({ status: LISTING_STATUSES.PUBLISHED })
      .select('title slug coverImage gallery packageDetails.accommodationImages packageDetails.activityImages packageDetails.itinerary.images')
      .lean(),
    MediaAsset.find({ visibility: 'PUBLIC' }).lean(),
  ]);

  const assetByPublicId = new Map(allPublicAssets.map((a) => [a.publicId, a]));

  const dedupeImages = (arr) => {
    const seen = new Set();
    const out = [];
    for (const img of arr) {
      if (!img || !img.url) continue;
      const key = img.publicId || img.url;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(img);
    }
    return out;
  };

  const destinationRows = [];
  for (const dest of destinations) {
    const imgs = dedupeImages([dest.coverImage, ...(dest.gallery || [])]);
    const accessResults = await Promise.all(imgs.map((img) => checkAssetAccessibility(img.url)));
    const stats = summarizeRecordImages({ images: imgs, assetByPublicId, accessResults });
    destinationRows.push({
      entityType: 'DESTINATION',
      id: String(dest._id),
      slug: dest.slug,
      name: dest.name,
      region: dest.stateProvince || dest.cityLocality || '',
      country: dest.country,
      hasCoverImage: Boolean(dest.coverImage?.url && dest.coverImage?.verificationStatus !== 'REJECTED'),
      galleryCount: (dest.gallery || []).length,
      coverSource: dest.coverImage?.sourceType || 'MISSING',
      ...stats,
    });
  }

  const attractionRows = [];
  for (const attr of attractions) {
    const imgs = (attr.imageAssets || []).filter((img) => img && img.url);
    const accessResults = await Promise.all(imgs.map((img) => checkAssetAccessibility(img.url)));
    const stats = summarizeRecordImages({ images: imgs, assetByPublicId, accessResults });
    attractionRows.push({
      entityType: 'ATTRACTION',
      id: String(attr._id),
      slug: attr.slug,
      name: attr.name,
      ...stats,
    });
  }

  let listingBrokenCount = 0;
  let listingsWithCover = 0;
  for (const l of listings) {
    const imgs = [
      l.coverImage,
      ...(l.gallery || []),
      ...(l.packageDetails?.accommodationImages || []),
      ...(l.packageDetails?.activityImages || []),
      ...((l.packageDetails?.itinerary || []).flatMap((d) => d.images || [])),
    ].filter((img) => img && img.url);
    if (l.coverImage?.url) listingsWithCover += 1;
    const accessResults = await Promise.all(imgs.map((img) => checkAssetAccessibility(img.url)));
    listingBrokenCount += accessResults.filter((r) => !r.ok).length;
  }

  const allRecords = [...destinationRows, ...attractionRows];
  const totalBroken =
    allRecords.reduce((acc, r) => acc + (r.brokenCount || 0), 0) + listingBrokenCount;

  const summary = {
    auditedAt: new Date().toISOString(),
    destinations: {
      total: destinationRows.length,
      withPhotographs: destinationRows.filter((d) => d.hasCoverImage).length,
      withoutPhotographs: destinationRows.filter((d) => !d.hasCoverImage).length,
    },
    attractions: {
      total: attractionRows.length,
      withPhotographs: attractionRows.filter((a) => a.imageCount > 0).length,
      withoutPhotographs: attractionRows.filter((a) => a.imageCount === 0).length,
    },
    marketplacePackages: {
      totalPublished: listings.length,
      withCoverImage: listingsWithCover,
    },
    mediaAssets: {
      totalPublic: allPublicAssets.length,
      curatedPhotographs: allPublicAssets.filter((a) => a.sourceType === 'CURATED_PHOTOGRAPH').length,
      providerUploads: allPublicAssets.filter((a) => a.sourceType === 'PROVIDER_UPLOAD').length,
      aiGenerated: allPublicAssets.filter((a) => a.sourceType === 'AI_GENERATED').length,
      verified: allPublicAssets.filter((a) => a.verificationStatus === 'VERIFIED').length,
      needsReview: allPublicAssets.filter((a) => a.verificationStatus === 'NEEDS_REVIEW').length,
      unverified: allPublicAssets.filter((a) => a.verificationStatus === 'UNVERIFIED').length,
      rejected: allPublicAssets.filter((a) => a.verificationStatus === 'REJECTED').length,
      withAttribution: allPublicAssets.filter((a) => Boolean(a.attribution)).length,
    },
    brokenImagesCount: totalBroken,
    manualReviewQueueCount: allRecords.filter(
      (r) => r.geographicReviewStatus === 'MANUAL_REVIEW_REQUIRED'
    ).length,
  };

  return { summary, destinationRows, attractionRows };
}

async function runCli() {
  const env = getEnv();
  await connectDatabase(env.mongodbUri);
  try {
    const report = await runImageQualityAudit();
    if (process.argv.includes('--json')) {
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    console.log('\n=== WANDERWISE IMAGE QUALITY AUDIT SUMMARY ===');
    console.log(JSON.stringify(report.summary, null, 2));
    console.log('\n--- Destination Image Audit ---');
    console.table(
      report.destinationRows.map((r) => ({
        id: r.id,
        name: r.name,
        region: r.region,
        cover: r.hasCoverImage ? 'PRESENT' : 'MISSING',
        gallery: r.galleryCount,
        source: r.coverSource,
        attribution: r.attributionStatus,
        verified: r.verificationStatus,
        urlCheck: r.brokenStatus,
      }))
    );
    console.log('\n--- Attraction Image Audit ---');
    console.table(
      report.attractionRows.map((r) => ({
        name: r.name,
        imgs: r.imageCount,
        missing: r.missingImageStatus,
        sourceMeta: r.sourceMetadataStatus,
        attribution: r.attributionStatus,
        verified: r.verificationStatus,
        urlCheck: r.brokenStatus,
        geoReview: r.geographicReviewStatus,
      }))
    );
  } finally {
    await disconnectDatabase();
  }
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  runCli().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
