import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { v2 as cloudinary } from 'cloudinary';
import multer from 'multer';
import { getEnv } from '../config/env.js';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../modules/audit/auditLog.model.js';
import { recordAuditLog } from '../modules/audit/audit.service.js';
import { Destination } from '../modules/destinations/destination.model.js';
import {
  MEDIA_SOURCE_TYPES,
  MEDIA_VERIFICATION_STATUSES,
  MediaAsset,
} from '../modules/destinations/mediaAsset.model.js';
import { MarketplaceListing } from '../modules/marketplace/marketplaceListing.model.js';
import { SellerProfile } from '../modules/sellers/sellerProfile.model.js';
import { Attraction } from '../modules/travelData/models/attraction.model.js';
import { SampleItinerary } from '../modules/travelData/models/sampleItinerary.model.js';
import { TravelGuide } from '../modules/travelData/models/travelGuide.model.js';
import { AppError } from '../utils/AppError.js';
import { logger } from '../utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(__dirname, '../..');

export function getPublicMediaDir() {
  if (process.env.NODE_ENV === 'test') {
    return path.join(os.tmpdir(), 'wanderwise-test-media');
  }
  return path.join(BACKEND_ROOT, 'uploads', 'public');
}

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const ALLOWED_VERIFICATION_DOC_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024; // 5 MB

const MIME_TO_EXT = Object.freeze({
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
});

function createSingleFileMiddleware({ allowedMimes, maxBytes, fieldName, typeErrorMsg }) {
  const uploader = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: 1 },
    fileFilter: (_req, file, cb) => {
      if (!allowedMimes.includes(file.mimetype)) {
        cb(new AppError(400, 'INVALID_FILE_TYPE', typeErrorMsg));
        return;
      }
      cb(null, true);
    },
  });

  return function multerMiddleware(req, res, next) {
    uploader.single(fieldName)(req, res, (err) => {
      if (!err) return next();
      if (err instanceof AppError) return next(err);
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(
          new AppError(400, 'FILE_TOO_LARGE', 'File size must not exceed 5 MB')
        );
      }
      return next(new AppError(400, 'MEDIA_UPLOAD_ERROR', err.message || 'Invalid upload'));
    });
  };
}

export const handleSingleImageUpload = createSingleFileMiddleware({
  allowedMimes: ALLOWED_IMAGE_MIME_TYPES,
  maxBytes: MAX_IMAGE_BYTES,
  fieldName: 'image',
  typeErrorMsg: 'Only JPEG, PNG, and WebP images are permitted',
});

export const handleVerificationDocumentUpload = createSingleFileMiddleware({
  allowedMimes: ALLOWED_VERIFICATION_DOC_MIME_TYPES,
  maxBytes: MAX_DOCUMENT_BYTES,
  fieldName: 'document',
  typeErrorMsg: 'Only PDF, JPEG, PNG, and WebP verification documents are permitted',
});

export const handleExpenseReceiptUpload = createSingleFileMiddleware({
  allowedMimes: ALLOWED_IMAGE_MIME_TYPES,
  maxBytes: MAX_IMAGE_BYTES,
  fieldName: 'receipt',
  typeErrorMsg: 'Only JPEG, PNG, and WebP receipt images are permitted',
});

export function verifyImageBufferSignature(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer)) return false;
  if (mimeType === 'image/jpeg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

export function verifyPdfBufferSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 7) return false;
  const header = buffer.subarray(0, 8).toString('ascii');
  return /^%PDF-\d\.\d/.test(header);
}

export function verifyVerificationDocumentSignature(buffer, mimeType) {
  if (!ALLOWED_VERIFICATION_DOC_MIME_TYPES.includes(mimeType)) {
    return false;
  }
  if (mimeType === 'application/pdf') {
    return verifyPdfBufferSignature(buffer);
  }
  return verifyImageBufferSignature(buffer, mimeType);
}

function configureCloudinary(env) {
  cloudinary.config({
    cloud_name: env.cloudinary.cloudName,
    api_key: env.cloudinary.apiKey,
    api_secret: env.cloudinary.apiSecret,
    secure: true,
  });
}

function hasCloudinaryCredentials(env) {
  return (
    env.cloudinary.mode === 'cloudinary' &&
    Boolean(env.cloudinary.cloudName && env.cloudinary.apiKey && env.cloudinary.apiSecret)
  );
}

function uploadBufferToCloudinary(buffer, uploadOptions) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(uploadOptions, (error, result) => {
      if (error) return reject(error);
      return resolve(result);
    });
    stream.end(buffer);
  });
}

function sanitizeSubdir(folder) {
  return (
    String(folder || 'general')
      .replace(/[^a-zA-Z0-9/_-]/g, '')
      .replace(/^\/+|\/+$/g, '') || 'general'
  );
}

async function storeLocalPublicFile(buffer, folder, mimeType) {
  const safeSubdir = sanitizeSubdir(folder);
  const ext = MIME_TO_EXT[mimeType] || 'jpg';
  const fileName = `${crypto.randomUUID()}.${ext}`;
  const targetDir = path.join(getPublicMediaDir(), safeSubdir);
  await fs.mkdir(targetDir, { recursive: true });
  await fs.writeFile(path.join(targetDir, fileName), buffer);
  return `/media/public/${safeSubdir}/${fileName}`;
}

async function removeLocalPublicFileIfExists(url) {
  if (!url || !String(url).startsWith('/media/public/')) return;
  const relativePath = String(url).replace(/^\/media\/public\//, '');
  const fullPath = path.resolve(getPublicMediaDir(), relativePath);
  const baseDir = path.resolve(getPublicMediaDir());
  if (!fullPath.startsWith(baseDir)) return;
  await fs.unlink(fullPath).catch(() => {});
}

export function serializeMediaAsset(asset) {
  return {
    assetId: String(asset._id),
    publicId: asset.publicId,
    url: asset.url,
    folder: asset.folder,
    altText: asset.altText || '',
    caption: asset.caption || '',
    sourceType: asset.sourceType || 'PROVIDER_UPLOAD',
    sourceUrl: asset.sourceUrl || '',
    attribution: asset.attribution || '',
    license: asset.license || '',
    destinationId: asset.destinationId ? String(asset.destinationId) : null,
    attractionId: asset.attractionId ? String(asset.attractionId) : null,
    verificationStatus: asset.verificationStatus || 'UNVERIFIED',
    moderationReason: asset.moderationReason || '',
    verifiedAt: asset.verifiedAt || null,
    uploadedBy: asset.uploadedBy ? String(asset.uploadedBy) : null,
    provider: asset.provider,
    mimeType: asset.mimeType,
    bytes: asset.bytes,
    createdAt: asset.createdAt,
  };
}

async function uploadPublicImageToFolder({
  file,
  folder,
  altLabel,
  metadata = {},
  actorId,
  actorRole,
  requestId,
}) {
  if (!file || !file.buffer) {
    throw new AppError(400, 'IMAGE_REQUIRED', 'An image file is required');
  }

  if (!verifyImageBufferSignature(file.buffer, file.mimetype)) {
    throw new AppError(
      400,
      'INVALID_FILE_CONTENT',
      'Image file content does not match a valid JPEG, PNG, or WebP signature'
    );
  }

  const env = getEnv();
  let publicId;
  let url;
  let provider;

  if (hasCloudinaryCredentials(env)) {
    configureCloudinary(env);
    const fileSlug = crypto.randomUUID();
    const uploaded = await uploadBufferToCloudinary(file.buffer, {
      folder,
      public_id: fileSlug,
      resource_type: 'image',
      overwrite: false,
    });
    publicId = uploaded.public_id;
    url = uploaded.secure_url;
    provider = 'cloudinary';
  } else {
    publicId = `${folder}/mock_${crypto.randomUUID()}`;
    url = await storeLocalPublicFile(file.buffer, folder, file.mimetype);
    provider = 'mock';
    logger.info({ publicId, provider, folder }, 'Stored public upload in local media adapter');
  }

  const cleanSourceType = MEDIA_SOURCE_TYPES.includes(metadata.sourceType)
    ? metadata.sourceType
    : 'PROVIDER_UPLOAD';
  const cleanVerification = MEDIA_VERIFICATION_STATUSES.includes(metadata.verificationStatus)
    ? metadata.verificationStatus
    : 'UNVERIFIED';

  const asset = await MediaAsset.create({
    publicId,
    url,
    folder,
    mimeType: file.mimetype,
    bytes: file.size,
    provider,
    visibility: 'PUBLIC',
    altText: String(altLabel || metadata.altText || file.originalname || 'Travel image')
      .trim()
      .slice(0, 240),
    caption: String(metadata.caption || '').trim().slice(0, 400),
    sourceType: cleanSourceType,
    sourceUrl: String(metadata.sourceUrl || '').trim().slice(0, 1000),
    attribution: String(metadata.attribution || '').trim().slice(0, 300),
    license: String(metadata.license || '').trim().slice(0, 160),
    destinationId: metadata.destinationId || null,
    attractionId: metadata.attractionId || null,
    verificationStatus: cleanVerification,
    uploadedBy: actorId,
  });

  await recordAuditLog({
    actorId,
    actorRole,
    action: AUDIT_ACTIONS.MEDIA_UPLOADED,
    entityType: AUDIT_ENTITY_TYPES.MEDIA,
    entityId: asset.publicId,
    changedFields: ['publicId', 'provider', 'folder', 'sourceType'],
    metadata: {
      provider,
      folder,
      mimeType: file.mimetype,
      bytes: file.size,
      sourceType: cleanSourceType,
    },
    requestId,
  });

  return serializeMediaAsset(asset);
}

export async function uploadDestinationImage({
  file,
  altLabel,
  metadata = {},
  actorId,
  actorRole,
  requestId,
}) {
  const env = getEnv();
  return uploadPublicImageToFolder({
    file,
    folder: env.cloudinary.folder,
    altLabel,
    metadata: {
      ...metadata,
      sourceType: metadata.sourceType || 'CURATED_PHOTOGRAPH',
    },
    actorId,
    actorRole,
    requestId,
  });
}

export async function uploadListingOrSellerImage({
  file,
  altLabel,
  metadata = {},
  actorId,
  actorRole,
  requestId,
}) {
  return uploadPublicImageToFolder({
    file,
    folder: 'wanderwise/listings',
    altLabel,
    metadata: {
      altText: metadata.altText,
      caption: metadata.caption,
      destinationId: metadata.destinationId,
      // Sellers may never self-assign CURATED_PHOTOGRAPH or VERIFIED status
      sourceType: 'PROVIDER_UPLOAD',
      verificationStatus: 'UNVERIFIED',
    },
    actorId,
    actorRole,
    requestId,
  });
}

/**
 * Stores private seller verification documents in an isolated private folder (never public destination folders)
 * using Cloudinary 'authenticated' delivery type or the documented mock private adapter.
 */
export async function uploadPrivateVerificationDocument({
  file,
  actorId,
  actorRole,
  requestId,
}) {
  if (!file || !file.buffer) {
    throw new AppError(400, 'DOCUMENT_REQUIRED', 'A verification document file is required');
  }

  if (!ALLOWED_VERIFICATION_DOC_MIME_TYPES.includes(file.mimetype)) {
    throw new AppError(
      400,
      'INVALID_FILE_TYPE',
      'Only PDF, JPEG, PNG, and WebP verification documents are permitted'
    );
  }

  if (!verifyVerificationDocumentSignature(file.buffer, file.mimetype)) {
    throw new AppError(
      400,
      'INVALID_FILE_CONTENT',
      'Verification document content does not match a valid PDF, JPEG, PNG, or WebP signature'
    );
  }

  const env = getEnv();
  const privateFolder = `wanderwise/private-seller-docs/${actorId}`;
  let publicId;
  let url;
  let provider;

  if (hasCloudinaryCredentials(env)) {
    configureCloudinary(env);
    const resourceType = file.mimetype === 'application/pdf' ? 'raw' : 'image';
    const uploaded = await uploadBufferToCloudinary(file.buffer, {
      folder: privateFolder,
      public_id: crypto.randomUUID(),
      resource_type: resourceType,
      type: 'authenticated',
      overwrite: false,
    });
    publicId = uploaded.public_id;
    url = `private://${uploaded.public_id}`;
    provider = 'cloudinary';
  } else {
    publicId = `${privateFolder}/mock_${crypto.randomUUID()}`;
    url = `private://${publicId}`;
    provider = 'mock';
  }

  const asset = await MediaAsset.create({
    publicId,
    url,
    folder: privateFolder,
    mimeType: file.mimetype,
    bytes: file.size,
    provider,
    visibility: 'PRIVATE',
    sourceType: 'PROVIDER_UPLOAD',
    uploadedBy: actorId,
  });

  await recordAuditLog({
    actorId,
    actorRole,
    action: AUDIT_ACTIONS.VERIFICATION_DOC_UPLOADED,
    entityType: AUDIT_ENTITY_TYPES.SELLER,
    entityId: String(actorId),
    changedFields: ['submittedDocuments'],
    metadata: { provider, mimeType: file.mimetype, bytes: file.size },
    requestId,
  });

  return {
    publicId: asset.publicId,
    provider: asset.provider,
    mimeType: asset.mimeType,
    bytes: asset.bytes,
  };
}

/**
 * Stores private expense receipt images in an isolated private folder using Cloudinary
 * 'authenticated' delivery type or the documented mock private adapter.
 */
export async function uploadPrivateExpenseReceipt({
  file,
  actorId,
  actorRole,
  tripId,
  requestId,
}) {
  if (!file || !file.buffer) {
    throw new AppError(400, 'RECEIPT_REQUIRED', 'A receipt image file is required');
  }

  if (!verifyImageBufferSignature(file.buffer, file.mimetype)) {
    throw new AppError(
      400,
      'INVALID_FILE_CONTENT',
      'Receipt file content does not match a valid JPEG, PNG, or WebP image'
    );
  }

  const env = getEnv();
  const privateFolder = `wanderwise/private-receipts/${tripId}`;
  let publicId;
  let url;
  let provider;

  if (hasCloudinaryCredentials(env)) {
    configureCloudinary(env);
    const uploaded = await uploadBufferToCloudinary(file.buffer, {
      folder: privateFolder,
      public_id: crypto.randomUUID(),
      resource_type: 'image',
      type: 'authenticated',
      overwrite: false,
    });
    publicId = uploaded.public_id;
    url = `private://${uploaded.public_id}`;
    provider = 'cloudinary';
  } else {
    publicId = `${privateFolder}/mock_${crypto.randomUUID()}`;
    url = `private://${publicId}`;
    provider = 'mock';
  }

  const asset = await MediaAsset.create({
    publicId,
    url,
    folder: privateFolder,
    mimeType: file.mimetype,
    bytes: file.size,
    provider,
    visibility: 'PRIVATE',
    sourceType: 'PROVIDER_UPLOAD',
    uploadedBy: actorId,
  });

  await recordAuditLog({
    actorId,
    actorRole,
    action: AUDIT_ACTIONS.RECEIPT_UPLOADED,
    entityType: AUDIT_ENTITY_TYPES.EXPENSE,
    entityId: String(tripId),
    changedFields: ['receipt'],
    metadata: { provider, mimeType: file.mimetype, bytes: file.size },
    requestId,
  });

  return {
    mediaAssetId: asset._id,
    publicId: asset.publicId,
    provider: asset.provider,
    originalFilename: file.originalname || 'receipt.jpg',
    mimeType: asset.mimeType,
    bytes: asset.bytes,
  };
}

/**
 * Generates an authorized short-lived access payload for a private verification document.
 * Must only be called after server-side ownership or ADMIN verification.
 */
export function buildAuthorizedPrivateDocAccess(doc) {
  const env = getEnv();
  if (doc.provider === 'cloudinary' && hasCloudinaryCredentials(env)) {
    configureCloudinary(env);
    const resourceType = doc.mimeType === 'application/pdf' ? 'raw' : 'image';
    const expiresAt = Math.floor(Date.now() / 1000) + 60;
    const signedUrl = cloudinary.utils.private_download_url(doc.publicId, '', {
      resource_type: resourceType,
      type: 'authenticated',
      expires_at: expiresAt,
      attachment: false,
    });
    return {
      accessMode: 'signed_url',
      signedUrl,
      expiresInSeconds: 60,
    };
  }

  return {
    accessMode: 'mock_authorized_stream',
    filename: doc.originalFilename,
    mimeType: doc.mimeType,
    bytes: doc.bytes,
    publicId: doc.publicId,
    notice:
      'Private document verified in mock storage adapter; configure CLOUDINARY_MODE=cloudinary for signed remote downloads.',
  };
}

export async function deletePrivateMediaAsset({ publicId }) {
  const asset = await MediaAsset.findOne({ publicId, visibility: 'PRIVATE' });
  if (!asset) return;

  const env = getEnv();
  if (asset.provider === 'cloudinary' && hasCloudinaryCredentials(env)) {
    configureCloudinary(env);
    const resourceType = asset.mimeType === 'application/pdf' ? 'raw' : 'image';
    await cloudinary.uploader.destroy(asset.publicId, {
      resource_type: resourceType,
      type: 'authenticated',
    });
  }
  await MediaAsset.deleteOne({ _id: asset._id });
}

export function toEmbeddedMediaItem(asset, inputItem = {}, defaultOrder = 0) {
  return {
    assetId: asset._id,
    publicId: asset.publicId,
    url: asset.url,
    altText: String(inputItem.altText || asset.altText || '').trim(),
    caption: String(inputItem.caption || asset.caption || '').trim(),
    sourceType: asset.sourceType || 'PROVIDER_UPLOAD',
    attribution: asset.attribution || '',
    license: asset.license || '',
    verificationStatus: asset.verificationStatus || 'UNVERIFIED',
    order: typeof inputItem.order === 'number' ? inputItem.order : defaultOrder,
  };
}

/**
 * Verifies media references in one batch query against registered PUBLIC MediaAssets.
 */
export async function resolveVerifiedMediaBatch({
  items = [],
  allowedOwnerId = null,
  disallowAiGenerated = false,
}) {
  const publicIds = Array.from(
    new Set(
      items
        .map((item) => item?.publicId)
        .filter((pid) => typeof pid === 'string' && pid.trim().length > 0)
    )
  );

  if (publicIds.length === 0) {
    return new Map();
  }

  const assets = await MediaAsset.find({
    publicId: { $in: publicIds },
    visibility: 'PUBLIC',
  }).lean();
  const assetMap = new Map(assets.map((a) => [a.publicId, a]));

  for (const pid of publicIds) {
    const asset = assetMap.get(pid);
    if (!asset) {
      throw new AppError(
        400,
        'UNREGISTERED_MEDIA_ASSET',
        `Media asset '${pid}' was not uploaded through the authorized media service`
      );
    }
    if (allowedOwnerId && String(asset.uploadedBy) !== String(allowedOwnerId)) {
      throw new AppError(
        403,
        'MEDIA_OWNERSHIP_FORBIDDEN',
        'You may only attach media assets uploaded by your account'
      );
    }
    if (asset.verificationStatus === 'REJECTED') {
      throw new AppError(
        400,
        'MEDIA_ASSET_REJECTED',
        `Media asset '${pid}' was rejected during moderation and cannot be attached`
      );
    }
    if (disallowAiGenerated && asset.sourceType === 'AI_GENERATED') {
      throw new AppError(
        400,
        'AI_MEDIA_FORBIDDEN_FOR_PROVIDER',
        'AI-generated imagery may not be attached to provider listings, accommodations, or activities'
      );
    }
  }

  return assetMap;
}

/**
 * Verifies coverImage and gallery/imageAssets items against registered PUBLIC MediaAssets.
 */
export async function resolveVerifiedMedia({
  coverImage,
  gallery,
  allowedOwnerId = null,
  disallowAiGenerated = false,
}) {
  const refs = [];
  if (coverImage?.publicId) refs.push(coverImage);
  if (Array.isArray(gallery)) {
    for (const item of gallery) {
      if (item?.publicId) refs.push(item);
    }
  }

  if (refs.length === 0) {
    return {
      coverImage: coverImage === null ? null : undefined,
      gallery: Array.isArray(gallery) ? [] : undefined,
    };
  }

  const assetMap = await resolveVerifiedMediaBatch({
    items: refs,
    allowedOwnerId,
    disallowAiGenerated,
  });

  const resolvedCover =
    coverImage === null
      ? null
      : coverImage?.publicId
        ? toEmbeddedMediaItem(assetMap.get(coverImage.publicId), coverImage, 0)
        : undefined;

  const resolvedGallery = Array.isArray(gallery)
    ? gallery.map((item, idx) =>
        toEmbeddedMediaItem(assetMap.get(item.publicId), item, idx)
      )
    : undefined;

  return { coverImage: resolvedCover, gallery: resolvedGallery };
}

/**
 * Verifies package-specific itinerary, accommodation, and activity images in one batch.
 */
export async function resolveVerifiedPackageMedia({ packageDetails, allowedOwnerId }) {
  if (!packageDetails || typeof packageDetails !== 'object') return packageDetails;

  const refs = [];
  for (const img of packageDetails.accommodationImages || []) {
    if (img?.publicId) refs.push(img);
  }
  for (const img of packageDetails.activityImages || []) {
    if (img?.publicId) refs.push(img);
  }
  for (const day of packageDetails.itinerary || []) {
    for (const img of day?.images || []) {
      if (img?.publicId) refs.push(img);
    }
  }

  if (refs.length === 0) return packageDetails;

  const assetMap = await resolveVerifiedMediaBatch({
    items: refs,
    allowedOwnerId,
    disallowAiGenerated: true,
  });

  return {
    ...packageDetails,
    accommodationImages: (packageDetails.accommodationImages || []).map((item, idx) =>
      toEmbeddedMediaItem(assetMap.get(item.publicId), item, idx)
    ),
    activityImages: (packageDetails.activityImages || []).map((item, idx) =>
      toEmbeddedMediaItem(assetMap.get(item.publicId), item, idx)
    ),
    itinerary: (packageDetails.itinerary || []).map((day) => ({
      ...day,
      images: (day.images || []).map((item, idx) =>
        toEmbeddedMediaItem(assetMap.get(item.publicId), item, idx)
      ),
    })),
  };
}

/**
 * Validates that attached images meet publication quality requirements before making a record public.
 */
export async function assertPublishableMediaItems(items = [], entityLabel = 'record') {
  const validItems = items.filter(Boolean);
  if (validItems.length === 0) return;

  const publicIds = validItems.map((i) => i.publicId).filter(Boolean);
  const assets =
    publicIds.length > 0
      ? await MediaAsset.find({ publicId: { $in: publicIds } }).lean()
      : [];
  const assetByPid = new Map(assets.map((a) => [a.publicId, a]));

  for (const item of validItems) {
    const asset = item.publicId ? assetByPid.get(item.publicId) : null;
    const verificationStatus = asset?.verificationStatus || item.verificationStatus;
    const altText = String(item.altText || asset?.altText || '').trim();
    const sourceType = asset?.sourceType || item.sourceType;
    const sourceUrl = String(asset?.sourceUrl || '').trim();
    const attribution = String(asset?.attribution || item.attribution || '').trim();

    if (verificationStatus === 'REJECTED') {
      throw new AppError(
        400,
        'MEDIA_VALIDATION_FAILED',
        `Cannot publish ${entityLabel}: one or more attached images were rejected by moderation.`
      );
    }
    if (!altText) {
      throw new AppError(
        400,
        'MEDIA_VALIDATION_FAILED',
        `Cannot publish ${entityLabel}: attached image "${item.publicId || item.url}" requires alt text.`
      );
    }
    if (sourceType === 'CURATED_PHOTOGRAPH' && asset && (!sourceUrl || !attribution)) {
      throw new AppError(
        400,
        'MEDIA_VALIDATION_FAILED',
        `Cannot publish ${entityLabel}: curated photograph "${item.publicId}" requires sourceUrl and attribution.`
      );
    }
  }
}

export async function listAdminMediaAssets(query = {}) {
  const {
    page = 1,
    limit = 24,
    verificationStatus,
    sourceType,
    destinationId,
    attractionId,
    q,
  } = query;

  const filter = { visibility: 'PUBLIC' };
  if (verificationStatus) filter.verificationStatus = verificationStatus;
  if (sourceType) filter.sourceType = sourceType;
  if (destinationId) filter.destinationId = destinationId;
  if (attractionId) filter.attractionId = attractionId;
  if (q) {
    const safe = String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(safe, 'i');
    filter.$or = [
      { altText: regex },
      { caption: regex },
      { attribution: regex },
      { publicId: regex },
    ];
  }

  const skip = (page - 1) * limit;
  const [docs, total] = await Promise.all([
    MediaAsset.find(filter)
      .populate('destinationId', 'name slug')
      .populate('attractionId', 'name slug')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    MediaAsset.countDocuments(filter),
  ]);

  return {
    items: docs.map((d) => ({
      ...serializeMediaAsset(d),
      destination: d.destinationId?._id
        ? { id: String(d.destinationId._id), name: d.destinationId.name, slug: d.destinationId.slug }
        : null,
      attraction: d.attractionId?._id
        ? { id: String(d.attractionId._id), name: d.attractionId.name, slug: d.attractionId.slug }
        : null,
    })),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function syncMediaAssetAcrossEntities(asset) {
  const syncFields = {
    url: asset.url,
    altText: asset.altText || '',
    caption: asset.caption || '',
    sourceType: asset.sourceType,
    attribution: asset.attribution || '',
    license: asset.license || '',
    verificationStatus: asset.verificationStatus,
  };

  await Promise.all([
    Destination.updateMany(
      { 'coverImage.publicId': asset.publicId },
      {
        $set: {
          'coverImage.url': syncFields.url,
          'coverImage.altText': syncFields.altText,
          'coverImage.caption': syncFields.caption,
          'coverImage.sourceType': syncFields.sourceType,
          'coverImage.attribution': syncFields.attribution,
          'coverImage.license': syncFields.license,
          'coverImage.verificationStatus': syncFields.verificationStatus,
        },
      }
    ),
    Destination.updateMany(
      { 'gallery.publicId': asset.publicId },
      {
        $set: {
          'gallery.$[elem].url': syncFields.url,
          'gallery.$[elem].altText': syncFields.altText,
          'gallery.$[elem].caption': syncFields.caption,
          'gallery.$[elem].sourceType': syncFields.sourceType,
          'gallery.$[elem].attribution': syncFields.attribution,
          'gallery.$[elem].license': syncFields.license,
          'gallery.$[elem].verificationStatus': syncFields.verificationStatus,
        },
      },
      { arrayFilters: [{ 'elem.publicId': asset.publicId }] }
    ),
    Attraction.updateMany(
      { 'imageAssets.publicId': asset.publicId },
      {
        $set: {
          'imageAssets.$[elem].url': syncFields.url,
          'imageAssets.$[elem].altText': syncFields.altText,
          'imageAssets.$[elem].caption': syncFields.caption,
          'imageAssets.$[elem].sourceType': syncFields.sourceType,
          'imageAssets.$[elem].attribution': syncFields.attribution,
          'imageAssets.$[elem].license': syncFields.license,
          'imageAssets.$[elem].verificationStatus': syncFields.verificationStatus,
        },
      },
      { arrayFilters: [{ 'elem.publicId': asset.publicId }] }
    ),
    TravelGuide.updateMany(
      { 'coverImage.publicId': asset.publicId },
      {
        $set: {
          'coverImage.verificationStatus': syncFields.verificationStatus,
          'coverImage.altText': syncFields.altText,
          'coverImage.caption': syncFields.caption,
          'coverImage.attribution': syncFields.attribution,
          'coverImage.license': syncFields.license,
        },
      }
    ),
    SampleItinerary.updateMany(
      { 'coverImage.publicId': asset.publicId },
      {
        $set: {
          'coverImage.verificationStatus': syncFields.verificationStatus,
          'coverImage.altText': syncFields.altText,
          'coverImage.caption': syncFields.caption,
        },
      }
    ),
    MarketplaceListing.updateMany(
      { 'coverImage.publicId': asset.publicId },
      {
        $set: {
          'coverImage.verificationStatus': syncFields.verificationStatus,
          'coverImage.altText': syncFields.altText,
          'coverImage.caption': syncFields.caption,
        },
      }
    ),
    MarketplaceListing.updateMany(
      { 'gallery.publicId': asset.publicId },
      {
        $set: {
          'gallery.$[elem].verificationStatus': syncFields.verificationStatus,
          'gallery.$[elem].altText': syncFields.altText,
          'gallery.$[elem].caption': syncFields.caption,
        },
      },
      { arrayFilters: [{ 'elem.publicId': asset.publicId }] }
    ),
  ]);
}

export async function moderateMediaAsset({
  assetId,
  payload,
  actorId,
  actorRole,
  requestId,
}) {
  const asset = await MediaAsset.findOne({ _id: assetId, visibility: 'PUBLIC' });
  if (!asset) {
    throw new AppError(404, 'MEDIA_NOT_FOUND', 'Public media asset not found');
  }

  if (payload.verificationStatus === 'REJECTED' && !String(payload.moderationReason || '').trim()) {
    throw new AppError(
      400,
      'MODERATION_REASON_REQUIRED',
      'A moderation reason is required when rejecting an image asset'
    );
  }

  const updatable = [
    'verificationStatus',
    'moderationReason',
    'altText',
    'caption',
    'sourceType',
    'sourceUrl',
    'attribution',
    'license',
    'destinationId',
    'attractionId',
  ];
  const changedFields = [];
  for (const field of updatable) {
    if (payload[field] !== undefined) {
      asset[field] = payload[field];
      changedFields.push(field);
    }
  }
  if (
    payload.verificationStatus &&
    payload.verificationStatus !== 'REJECTED' &&
    payload.moderationReason === undefined
  ) {
    asset.moderationReason = '';
  }
  if (payload.verificationStatus === 'VERIFIED' || payload.verificationStatus === 'REJECTED') {
    asset.verifiedBy = actorId;
    asset.verifiedAt = new Date();
  }

  await asset.save();
  await syncMediaAssetAcrossEntities(asset);

  await recordAuditLog({
    actorId,
    actorRole,
    action: AUDIT_ACTIONS.MEDIA_MODERATED,
    entityType: AUDIT_ENTITY_TYPES.MEDIA,
    entityId: asset.publicId,
    changedFields,
    metadata: {
      verificationStatus: asset.verificationStatus,
      moderationReason: asset.moderationReason || '',
    },
    requestId,
  });

  return serializeMediaAsset(asset);
}

/**
 * Deletes an unused registered PUBLIC media asset.
 */
export async function deleteUnusedDestinationMedia({
  publicId,
  actorId,
  actorRole,
  requestId,
}) {
  const asset = await MediaAsset.findOne({ publicId, visibility: 'PUBLIC' });
  if (!asset) {
    throw new AppError(404, 'MEDIA_NOT_FOUND', 'Media asset not found');
  }

  const [inDest, inAttr, inGuide, inItin, inListing, inSeller] = await Promise.all([
    Destination.exists({
      $or: [{ 'coverImage.publicId': publicId }, { 'gallery.publicId': publicId }],
    }),
    Attraction.exists({ 'imageAssets.publicId': publicId }),
    TravelGuide.exists({
      $or: [{ 'coverImage.publicId': publicId }, { 'imageAssets.publicId': publicId }],
    }),
    SampleItinerary.exists({
      $or: [{ 'coverImage.publicId': publicId }, { 'days.image.publicId': publicId }],
    }),
    MarketplaceListing.exists({
      $or: [
        { 'coverImage.publicId': publicId },
        { 'gallery.publicId': publicId },
        { 'packageDetails.itinerary.images.publicId': publicId },
        { 'packageDetails.accommodationImages.publicId': publicId },
        { 'packageDetails.activityImages.publicId': publicId },
      ],
    }),
    SellerProfile.exists({
      $or: [{ 'coverImage.publicId': publicId }, { 'logo.publicId': publicId }],
    }),
  ]);

  if (inDest || inAttr || inGuide || inItin || inListing || inSeller) {
    throw new AppError(
      409,
      'MEDIA_IN_USE',
      'Cannot delete media that is still attached to a destination, attraction, guide, itinerary, or listing'
    );
  }

  const env = getEnv();
  if (asset.provider === 'cloudinary' && hasCloudinaryCredentials(env)) {
    configureCloudinary(env);
    await cloudinary.uploader.destroy(asset.publicId, { resource_type: 'image' });
  }
  await removeLocalPublicFileIfExists(asset.url);

  await MediaAsset.deleteOne({ _id: asset._id });

  await recordAuditLog({
    actorId,
    actorRole,
    action: AUDIT_ACTIONS.MEDIA_DELETED,
    entityType: AUDIT_ENTITY_TYPES.MEDIA,
    entityId: publicId,
    changedFields: ['deleted'],
    metadata: { provider: asset.provider },
    requestId,
  });
}
