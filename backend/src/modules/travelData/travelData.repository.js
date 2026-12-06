import { Destination, DESTINATION_STATUSES } from '../destinations/destination.model.js';
import { filterPublicMediaItems, sanitizePublicCoverImage } from '../destinations/mediaItem.schema.js';
import { parseSearchQuery } from '../destinations/destination.search.js';
import { Activity } from './models/activity.model.js';
import { Attraction } from './models/attraction.model.js';
import { DestinationBudget } from './models/destinationBudget.model.js';
import { KNOWLEDGE_PUBLICATION_STATUSES } from './models/provenance.schema.js';
import { SampleItinerary } from './models/sampleItinerary.model.js';
import { TravelGuide } from './models/travelGuide.model.js';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const PUBLIC_PROVENANCE_EXCLUSION = '-sourceMetadata.verificationNotes -rejectionReason';

export async function findPublishedDestinations(query) {
  const {
    q,
    country,
    state,
    category,
    activity,
    budgetLevel,
    season,
    sort = 'featured',
    page = 1,
    limit = 12,
  } = query;

  const filter = { status: DESTINATION_STATUSES.PUBLISHED };

  if (country) {
    filter.country = { $regex: new RegExp(`^${escapeRegex(country)}$`, 'i') };
  }
  if (state) {
    filter.stateProvince = { $regex: new RegExp(escapeRegex(state), 'i') };
  }
  if (category) {
    filter.categories = String(category).trim().toUpperCase();
  }
  if (activity) {
    filter.activityTags = String(activity).trim().toLowerCase();
  }
  if (budgetLevel) {
    filter.budgetLevel = budgetLevel;
  }
  if (season) {
    filter.bestTimeToVisit = String(season).trim().toUpperCase();
  }

  if (q) {
    const parsed = parseSearchQuery(q);
    if (parsed.tokens?.length > 0) {
      filter.searchTokens = { $all: parsed.tokens };
    } else if (String(q).trim()) {
      const regex = new RegExp(escapeRegex(q), 'i');
      filter.$or = [
        { name: regex },
        { cityLocality: regex },
        { stateProvince: regex },
        { country: regex },
      ];
    }
  }

  let sortClause = { featured: -1, publishedAt: -1, name: 1 };
  if (sort === 'name_asc') sortClause = { name: 1 };
  if (sort === 'name_desc') sortClause = { name: -1 };
  if (sort === 'newest') sortClause = { publishedAt: -1, createdAt: -1 };

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    Destination.find(filter)
      .select(
        'name slug shortDescription country countryCode stateProvince cityLocality destinationType categories activityTags budgetLevel bestTimeToVisit typicalDurationDays indicativeBudget coverImage featured publishedAt'
      )
      .sort(sortClause)
      .skip(skip)
      .limit(limit)
      .lean(),
    Destination.countDocuments(filter),
  ]);

  return {
    items: items.map((d) => ({ ...d, coverImage: sanitizePublicCoverImage(d.coverImage) })),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function findPublishedDestinationBySlug(slug) {
  const doc = await Destination.findOne({
    slug: String(slug).toLowerCase(),
    status: DESTINATION_STATUSES.PUBLISHED,
  })
    .select('-provenance.verificationNotes -rejectionReason -searchTokens')
    .lean();
  if (!doc) return null;
  return {
    ...doc,
    coverImage: sanitizePublicCoverImage(doc.coverImage),
    gallery: filterPublicMediaItems(doc.gallery),
  };
}

export async function findPublishedDestinationById(id) {
  return Destination.findOne({
    _id: id,
    status: DESTINATION_STATUSES.PUBLISHED,
  })
    .select('_id name slug country stateProvince status')
    .lean();
}

export async function findPublishedAttractions({ destinationId, category, activity, page = 1, limit = 20 }) {
  const filter = { publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED };
  if (destinationId) {
    const dest = await findPublishedDestinationById(destinationId);
    if (!dest) {
      return { items: [], total: 0, page, limit, totalPages: 1 };
    }
    filter.destinationId = dest._id;
  } else {
    const pubDestIds = await Destination.find({ status: DESTINATION_STATUSES.PUBLISHED }).distinct('_id');
    filter.destinationId = { $in: pubDestIds };
  }
  if (category) filter.category = category;
  if (activity) filter.activityTags = String(activity).trim().toLowerCase();

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    Attraction.find(filter)
      .select(PUBLIC_PROVENANCE_EXCLUSION)
      .sort({ name: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Attraction.countDocuments(filter),
  ]);

  return {
    items: items.map((attr) => ({
      ...attr,
      imageAssets: filterPublicMediaItems(attr.imageAssets),
    })),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function findActiveActivities() {
  return Activity.find({ isActive: true }).sort({ category: 1, name: 1 }).lean();
}

export async function findPublishedGuidesByDestination(destinationId) {
  const docs = await TravelGuide.find({
    destinationId,
    publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
  })
    .select(PUBLIC_PROVENANCE_EXCLUSION)
    .sort({ category: 1, title: 1 })
    .lean();
  return docs.map((g) => ({
    ...g,
    coverImage: sanitizePublicCoverImage(g.coverImage),
    imageAssets: filterPublicMediaItems(g.imageAssets),
  }));
}

export async function findPublishedBudgetsByDestination(destinationId) {
  return DestinationBudget.find({
    destinationId,
    publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
  })
    .select(PUBLIC_PROVENANCE_EXCLUSION)
    .sort({ budgetLevel: 1 })
    .lean();
}

export async function findPublishedItinerariesByDestination(destinationId) {
  const docs = await SampleItinerary.find({
    destinationId,
    publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
  })
    .select(PUBLIC_PROVENANCE_EXCLUSION)
    .sort({ durationDays: 1, title: 1 })
    .lean();
  return docs.map((itin) => ({
    ...itin,
    coverImage: sanitizePublicCoverImage(itin.coverImage),
    days: (itin.days || []).map((d) => ({
      ...d,
      image: sanitizePublicCoverImage(d.image),
    })),
  }));
}
