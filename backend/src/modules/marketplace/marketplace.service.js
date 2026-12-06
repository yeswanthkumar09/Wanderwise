import { AppError } from '../../utils/AppError.js';
import { filterPublicMediaItems, sanitizePublicCoverImage } from '../destinations/mediaItem.schema.js';
import { NOTIFICATION_TYPES } from '../notifications/notification.model.js';
import { createNotification } from '../notifications/notification.service.js';
import { SellerProfile } from '../sellers/sellerProfile.model.js';
import { createTrip } from '../trips/trip.service.js';
import { ItineraryDay } from '../trips/itineraryDay.model.js';
import { ItineraryActivity } from '../trips/itineraryActivity.model.js';
import { Attraction } from '../travelData/models/attraction.model.js';
import {
  SELLER_APPLICATION_STATUSES,
  USER_ROLES,
  USER_STATUSES,
  User,
} from '../users/user.model.js';
import { BOOKING_REQUEST_STATUSES, BookingRequest } from './bookingRequest.model.js';
import { INQUIRY_STATUSES, Inquiry } from './inquiry.model.js';
import {
  LISTING_CATEGORIES,
  LISTING_STATUSES,
  MarketplaceListing,
} from './marketplaceListing.model.js';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serializePublicSellerSummary(profile) {
  if (!profile) return null;
  return {
    sellerId: String(profile.userId),
    businessName: profile.businessName,
    businessDescription: profile.businessDescription || '',
    businessType: profile.businessType || '',
    country: profile.country || '',
    state: profile.state || '',
    city: profile.city || '',
    website: profile.website || '',
    logo: profile.logo || null,
    coverImage: profile.coverImage || null,
    serviceCategories: profile.serviceCategories || [],
    supportedRegions: profile.supportedRegions || [],
    languages: profile.languages || [],
    verified: profile.verificationStatus === SELLER_APPLICATION_STATUSES.VERIFIED,
  };
}

function serializePublicListing(doc, sellerProfile = null, { summaryOnly = false } = {}) {
  const pkg = doc.packageDetails
    ? summaryOnly
      ? {
          packageType: doc.packageDetails.packageType,
          durationDays: doc.packageDetails.durationDays,
          durationNights: doc.packageDetails.durationNights,
          travelStyle: doc.packageDetails.travelStyle || '',
          activityCategories: doc.packageDetails.activityCategories || [],
          groupSize: doc.packageDetails.groupSize || null,
          departureCount: (doc.packageDetails.departureSchedules || []).length,
          nextDepartureDate:
            (doc.packageDetails.departureSchedules || [])
              .map((s) => s.startDate)
              .filter(Boolean)
              .sort((a, b) => new Date(a) - new Date(b))[0] || null,
          pricingDetails: doc.packageDetails.pricingDetails || null,
        }
      : {
          ...doc.packageDetails,
          accommodationImages: filterPublicMediaItems(doc.packageDetails.accommodationImages),
          activityImages: filterPublicMediaItems(doc.packageDetails.activityImages),
          itinerary: (doc.packageDetails.itinerary || []).map((day) => ({
            ...day,
            images: filterPublicMediaItems(day.images),
          })),
        }
    : null;

  return {
    id: String(doc._id),
    sellerId: String(doc.sellerId),
    title: doc.title,
    slug: doc.slug,
    shortDescription: doc.shortDescription,
    detailedDescription: summaryOnly ? undefined : doc.detailedDescription,
    category: doc.category,
    subcategory: doc.subcategory || '',
    serviceLocation: doc.serviceLocation,
    destinationId: doc.destinationId ? String(doc.destinationId) : null,
    serviceDuration: doc.serviceDuration || null,
    groupCapacity: doc.groupCapacity || null,
    includedServices: summaryOnly ? undefined : doc.includedServices || [],
    excludedServices: summaryOnly ? undefined : doc.excludedServices || [],
    requirements: summaryOnly ? undefined : doc.requirements || [],
    importantInformation: summaryOnly ? undefined : doc.importantInformation || '',
    cancellationInformation: summaryOnly ? undefined : doc.cancellationInformation || '',
    pricing: doc.pricing,
    coverImage: sanitizePublicCoverImage(doc.coverImage),
    gallery: summaryOnly ? [] : filterPublicMediaItems(doc.gallery),
    packageDetails: pkg,
    publishedAt: doc.publishedAt,
    seller: serializePublicSellerSummary(sellerProfile),
  };
}

async function getEligibleVerifiedSellerIds() {
  const users = await User.find({
    role: USER_ROLES.SELLER,
    status: USER_STATUSES.ACTIVE,
    sellerApplicationStatus: SELLER_APPLICATION_STATUSES.VERIFIED,
  })
    .select('_id')
    .lean();
  return users.map((u) => u._id);
}

export async function listPublicListings(query) {
  const eligibleSellerIds = await getEligibleVerifiedSellerIds();
  if (eligibleSellerIds.length === 0) {
    return {
      items: [],
      facets: { countries: [] },
      meta: { page: query.page, limit: query.limit, total: 0, totalPages: 1 },
    };
  }

  const filter = {
    status: LISTING_STATUSES.PUBLISHED,
    sellerId: { $in: eligibleSellerIds },
  };

  if (query.q) {
    const safePattern = new RegExp(escapeRegex(query.q), 'i');
    filter.$or = [
      { title: safePattern },
      { shortDescription: safePattern },
      { 'serviceLocation.country': safePattern },
      { 'serviceLocation.city': safePattern },
      { category: safePattern },
    ];
  }

  if (query.category) filter.category = query.category;
  if (query.destinationId) filter.destinationId = query.destinationId;
  if (query.country) {
    filter['serviceLocation.country'] = new RegExp(`^${escapeRegex(query.country)}$`, 'i');
  }
  if (query.city) {
    filter['serviceLocation.city'] = new RegExp(`^${escapeRegex(query.city)}$`, 'i');
  }
  if (typeof query.minPrice === 'number' || typeof query.maxPrice === 'number') {
    filter['pricing.amount'] = {};
    if (typeof query.minPrice === 'number') filter['pricing.amount'].$gte = query.minPrice;
    if (typeof query.maxPrice === 'number') filter['pricing.amount'].$lte = query.maxPrice;
  }
  if (query.durationUnit) {
    filter['serviceDuration.unit'] = query.durationUnit;
  }
  if (typeof query.maxDuration === 'number') {
    if (query.packageType || query.category === 'TRAVEL_PACKAGES') {
      filter['packageDetails.durationDays'] = {
        ...(filter['packageDetails.durationDays'] || {}),
        $lte: query.maxDuration,
      };
    } else {
      filter['serviceDuration.value'] = { $ne: null, $lte: query.maxDuration };
    }
  }
  if (typeof query.minDuration === 'number') {
    filter['packageDetails.durationDays'] = {
      ...(filter['packageDetails.durationDays'] || {}),
      $gte: query.minDuration,
    };
  }
  if (query.packageType) {
    filter['packageDetails.packageType'] = query.packageType;
  }
  if (query.travelStyle) {
    filter['packageDetails.travelStyle'] = new RegExp(`^${escapeRegex(query.travelStyle)}$`, 'i');
  }
  if (query.activityCategory) {
    filter['packageDetails.activityCategories'] = new RegExp(
      `^${escapeRegex(query.activityCategory)}$`,
      'i'
    );
  }
  if (typeof query.groupSize === 'number') {
    filter.$and = filter.$and || [];
    filter.$and.push({
      $or: [
        { 'packageDetails.groupSize.max': null },
        { 'packageDetails.groupSize.max': { $gte: query.groupSize } },
        { 'groupCapacity.max': null },
        { 'groupCapacity.max': { $gte: query.groupSize } },
      ],
    });
  }
  if (query.departureFrom || query.departureTo) {
    const depRange = {};
    if (query.departureFrom) depRange.$gte = new Date(query.departureFrom);
    if (query.departureTo) depRange.$lte = new Date(query.departureTo);
    filter['packageDetails.departureSchedules.startDate'] = depRange;
  }

  const sortMap = {
    newest: { publishedAt: -1, createdAt: -1 },
    price_asc: { 'pricing.amount': 1, title: 1 },
    price_desc: { 'pricing.amount': -1, title: 1 },
    title_asc: { title: 1 },
  };
  const sort = sortMap[query.sort] || sortMap.newest;
  const skip = (query.page - 1) * query.limit;

  const [docs, total, countries] = await Promise.all([
    MarketplaceListing.find(filter)
      .select('-packageDetails.itinerary -gallery -detailedDescription')
      .sort(sort)
      .skip(skip)
      .limit(query.limit)
      .lean(),
    MarketplaceListing.countDocuments(filter),
    MarketplaceListing.distinct('serviceLocation.country', {
      status: LISTING_STATUSES.PUBLISHED,
      sellerId: { $in: eligibleSellerIds },
    }),
  ]);

  const sellerProfileIds = Array.from(new Set(docs.map((d) => String(d.sellerProfileId))));
  const profiles =
    sellerProfileIds.length > 0
      ? await SellerProfile.find({ _id: { $in: sellerProfileIds } }).lean()
      : [];
  const profileMap = new Map(profiles.map((p) => [String(p._id), p]));

  return {
    items: docs.map((d) =>
      serializePublicListing(d, profileMap.get(String(d.sellerProfileId)), { summaryOnly: true })
    ),
    facets: {
      countries: countries.filter(Boolean).sort(),
    },
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getPublicListingBySlug(slug) {
  const eligibleSellerIds = await getEligibleVerifiedSellerIds();
  const doc = await MarketplaceListing.findOneAndUpdate(
    {
      slug: String(slug).toLowerCase(),
      status: LISTING_STATUSES.PUBLISHED,
      sellerId: { $in: eligibleSellerIds },
    },
    { $inc: { viewCount: 1 } },
    { new: true }
  ).lean();

  if (!doc) {
    throw new AppError(404, 'LISTING_NOT_FOUND', 'Marketplace listing not found');
  }

  const sellerProfile = await SellerProfile.findById(doc.sellerProfileId).lean();
  return {
    listing: serializePublicListing(doc, sellerProfile),
  };
}

export async function getMarketplaceCategories() {
  const counts = await MarketplaceListing.aggregate([
    { $match: { status: LISTING_STATUSES.PUBLISHED } },
    { $group: { _id: '$category', count: { $sum: 1 } } },
  ]);
  const countMap = new Map(counts.map((c) => [c._id, c.count]));
  return LISTING_CATEGORIES.map((category) => ({
    category,
    publishedCount: countMap.get(category) || 0,
  }));
}

export async function getPublicSellerProfile(sellerId) {
  const sellerUser = await User.findOne({
    _id: sellerId,
    role: USER_ROLES.SELLER,
    status: USER_STATUSES.ACTIVE,
    sellerApplicationStatus: SELLER_APPLICATION_STATUSES.VERIFIED,
  })
    .select('_id')
    .lean();

  if (!sellerUser) {
    throw new AppError(404, 'SELLER_NOT_FOUND', 'Verified travel provider not found');
  }

  const profile = await SellerProfile.findOne({ userId: sellerId }).lean();
  if (!profile) {
    throw new AppError(404, 'SELLER_NOT_FOUND', 'Provider profile not found');
  }

  const listings = await MarketplaceListing.find({
    sellerId,
    status: LISTING_STATUSES.PUBLISHED,
  })
    .sort({ publishedAt: -1 })
    .limit(12)
    .lean();

  return {
    seller: serializePublicSellerSummary(profile),
    listings: listings.map((l) => serializePublicListing(l, profile)),
  };
}

// =========================================================================
// Customer Inquiries
// =========================================================================

async function findPublishedEligibleListingOrThrow(listingId) {
  const listing = await MarketplaceListing.findOne({
    _id: listingId,
    status: LISTING_STATUSES.PUBLISHED,
  }).lean();

  if (!listing) {
    throw new AppError(
      404,
      'LISTING_NOT_FOUND',
      'Published marketplace listing not found'
    );
  }

  const sellerEligible = await User.exists({
    _id: listing.sellerId,
    role: USER_ROLES.SELLER,
    status: USER_STATUSES.ACTIVE,
    sellerApplicationStatus: SELLER_APPLICATION_STATUSES.VERIFIED,
  });

  if (!sellerEligible) {
    throw new AppError(
      404,
      'LISTING_NOT_AVAILABLE',
      'This listing provider is currently unavailable'
    );
  }

  return listing;
}

export async function createCustomerInquiry({ customerId, listingId, subject, message }) {
  const listing = await findPublishedEligibleListingOrThrow(listingId);

  const inquiry = await Inquiry.create({
    customerId,
    sellerId: listing.sellerId,
    listingId: listing._id,
    subject,
    message,
    status: INQUIRY_STATUSES.OPEN,
  });

  await createNotification({
    userId: listing.sellerId,
    type: NOTIFICATION_TYPES.NEW_INQUIRY,
    title: 'New customer inquiry received',
    message: `A traveler asked about "${listing.title}": ${subject}`,
    entityType: 'INQUIRY',
    entityId: String(inquiry._id),
    linkRoute: '/seller/inquiries',
    dedupeKey: `new_inquiry:${inquiry._id}`,
  });

  return getCustomerInquiryById({ inquiryId: inquiry._id, customerId });
}

export async function listCustomerInquiries({ customerId, page = 1, limit = 20, status }) {
  const filter = { customerId };
  if (status) filter.status = status;
  const skip = (page - 1) * limit;

  const [docs, total] = await Promise.all([
    Inquiry.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('listingId', 'title slug category')
      .lean(),
    Inquiry.countDocuments(filter),
  ]);

  return {
    items: docs.map((i) => ({
      id: String(i._id),
      subject: i.subject,
      message: i.message,
      status: i.status,
      sellerResponse: i.sellerResponse || '',
      respondedAt: i.respondedAt,
      closedAt: i.closedAt,
      createdAt: i.createdAt,
      listing: i.listingId
        ? {
            id: String(i.listingId._id),
            title: i.listingId.title,
            slug: i.listingId.slug,
            category: i.listingId.category,
          }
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

export async function getCustomerInquiryById({ inquiryId, customerId }) {
  const doc = await Inquiry.findById(inquiryId)
    .populate('listingId', 'title slug category')
    .lean();

  if (!doc) {
    throw new AppError(404, 'INQUIRY_NOT_FOUND', 'Inquiry not found');
  }
  if (String(doc.customerId) !== String(customerId)) {
    throw new AppError(403, 'INQUIRY_FORBIDDEN', 'You may only access your own inquiries');
  }

  return {
    id: String(doc._id),
    subject: doc.subject,
    message: doc.message,
    status: doc.status,
    sellerResponse: doc.sellerResponse || '',
    respondedAt: doc.respondedAt,
    closedAt: doc.closedAt,
    createdAt: doc.createdAt,
    listing: doc.listingId
      ? {
          id: String(doc.listingId._id),
          title: doc.listingId.title,
          slug: doc.listingId.slug,
          category: doc.listingId.category,
        }
      : null,
  };
}

export async function closeCustomerInquiry({ inquiryId, customerId }) {
  const doc = await Inquiry.findById(inquiryId);
  if (!doc) {
    throw new AppError(404, 'INQUIRY_NOT_FOUND', 'Inquiry not found');
  }
  if (String(doc.customerId) !== String(customerId)) {
    throw new AppError(403, 'INQUIRY_FORBIDDEN', 'You may only close your own inquiries');
  }
  if (doc.status === INQUIRY_STATUSES.CLOSED) {
    throw new AppError(400, 'INQUIRY_ALREADY_CLOSED', 'Inquiry is already closed');
  }

  doc.status = INQUIRY_STATUSES.CLOSED;
  doc.closedAt = new Date();
  doc.closedBy = customerId;
  await doc.save();

  return getCustomerInquiryById({ inquiryId: doc._id, customerId });
}

// =========================================================================
// Customer Booking Requests (Request/Response only — NO payment/confirmation)
// =========================================================================

export async function createCustomerBookingRequest({
  customerId,
  listingId,
  requestedDate,
  requestedEndDate,
  departureScheduleId,
  requestedGroupSize,
  customerMessage = '',
}) {
  const listing = await findPublishedEligibleListingOrThrow(listingId);

  const startOfToday = new Date();
  startOfToday.setUTCHours(0, 0, 0, 0);

  let normalizedDate;
  let normalizedEndDate = requestedEndDate ? new Date(requestedEndDate) : null;
  let packageType = '';
  let departureLabel = '';
  let selectedScheduleId = '';
  let effectiveAmount = listing.pricing?.amount ?? null;
  let effectiveCurrency = listing.pricing?.currency || 'USD';

  const pkg = listing.category === 'TRAVEL_PACKAGES' ? listing.packageDetails : null;
  if (pkg?.packageType === 'FIXED_DEPARTURE') {
    packageType = 'FIXED_DEPARTURE';
    const schedules = pkg.departureSchedules || [];
    const matched = schedules.find((s) => s.scheduleId === departureScheduleId);
    if (!matched) {
      throw new AppError(
        400,
        'DEPARTURE_SCHEDULE_REQUIRED',
        'Please select a valid listed departure schedule for this fixed-departure package'
      );
    }
    normalizedDate = new Date(matched.startDate);
    normalizedDate.setUTCHours(0, 0, 0, 0);
    normalizedEndDate = new Date(matched.endDate);
    normalizedEndDate.setUTCHours(0, 0, 0, 0);
    selectedScheduleId = matched.scheduleId;
    departureLabel = `${normalizedDate.toISOString().slice(0, 10)} to ${normalizedEndDate.toISOString().slice(0, 10)}`;

    if (matched.minGroupSize && requestedGroupSize < matched.minGroupSize) {
      throw new AppError(
        400,
        'GROUP_SIZE_TOO_SMALL',
        `Minimum group size for this departure is ${matched.minGroupSize}`
      );
    }
    if (matched.capacity && requestedGroupSize > matched.capacity) {
      throw new AppError(
        400,
        'GROUP_SIZE_EXCEEDS_CAPACITY',
        `Maximum declared capacity for this departure is ${matched.capacity}`
      );
    }
    if (typeof matched.priceOverride?.amount === 'number') {
      effectiveAmount = matched.priceOverride.amount;
      if (matched.priceOverride.currency) {
        effectiveCurrency = matched.priceOverride.currency;
      }
    }
  } else {
    if (!requestedDate) {
      throw new AppError(400, 'INVALID_REQUESTED_DATE', 'Requested date is required');
    }
    const parsedDate = new Date(requestedDate);
    if (parsedDate < startOfToday) {
      throw new AppError(
        400,
        'INVALID_REQUESTED_DATE',
        'Requested date cannot be in the past'
      );
    }
    normalizedDate = new Date(parsedDate);
    normalizedDate.setUTCHours(0, 0, 0, 0);

    if (pkg?.packageType === 'FLEXIBLE') {
      packageType = 'FLEXIBLE';
      const minAdvance = pkg.flexibleDatePolicy?.minAdvanceDays ?? 0;
      if (minAdvance > 0) {
        const minAllowed = new Date(startOfToday);
        minAllowed.setUTCDate(minAllowed.getUTCDate() + minAdvance);
        if (normalizedDate < minAllowed) {
          throw new AppError(
            400,
            'ADVANCE_NOTICE_REQUIRED',
            `This flexible package requires at least ${minAdvance} day(s) advance notice`
          );
        }
      }
    }
  }

  const minCap = pkg?.groupSize?.min ?? listing.groupCapacity?.min;
  const maxCap = pkg?.groupSize?.max ?? listing.groupCapacity?.max;

  if (minCap && requestedGroupSize < minCap) {
    throw new AppError(
      400,
      'GROUP_SIZE_TOO_SMALL',
      `Minimum group size for this service is ${minCap}`
    );
  }

  if (maxCap && requestedGroupSize > maxCap) {
    throw new AppError(
      400,
      'GROUP_SIZE_EXCEEDS_CAPACITY',
      `Maximum group size for this service is ${maxCap}`
    );
  }

  const duplicatePending = await BookingRequest.exists({
    customerId,
    listingId: listing._id,
    requestedDate: normalizedDate,
    status: BOOKING_REQUEST_STATUSES.PENDING,
  });

  if (duplicatePending) {
    throw new AppError(
      409,
      'DUPLICATE_BOOKING_REQUEST',
      'You already have a pending booking request for this listing on the requested date'
    );
  }

  const requestRecord = await BookingRequest.create({
    customerId,
    sellerId: listing.sellerId,
    listingId: listing._id,
    requestedDate: normalizedDate,
    requestedEndDate: normalizedEndDate,
    packageType,
    departureScheduleId: selectedScheduleId,
    departureLabel,
    requestedGroupSize,
    customerMessage,
    priceSnapshot: {
      amount: effectiveAmount,
      unit: listing.pricing?.unit || '',
      pricingType: listing.pricing?.pricingType || 'ESTIMATED',
    },
    currency: effectiveCurrency,
    status: BOOKING_REQUEST_STATUSES.PENDING,
  });

  await createNotification({
    userId: listing.sellerId,
    type: NOTIFICATION_TYPES.NEW_BOOKING_REQUEST,
    title: 'New booking request received',
    message: `A customer submitted a request for "${listing.title}" (${requestedGroupSize} traveler(s)).`,
    entityType: 'BOOKING_REQUEST',
    entityId: String(requestRecord._id),
    linkRoute: '/seller/bookings',
    dedupeKey: `new_booking_request:${requestRecord._id}`,
  });

  return getCustomerBookingRequestById({
    bookingRequestId: requestRecord._id,
    customerId,
  });
}

export async function listCustomerBookingRequests({
  customerId,
  page = 1,
  limit = 20,
  status,
}) {
  const filter = { customerId };
  if (status) filter.status = status;
  const skip = (page - 1) * limit;

  const [docs, total] = await Promise.all([
    BookingRequest.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('listingId', 'title slug category')
      .lean(),
    BookingRequest.countDocuments(filter),
  ]);

  return {
    items: docs.map((b) => ({
      id: String(b._id),
      requestedDate: b.requestedDate,
      requestedEndDate: b.requestedEndDate || null,
      packageType: b.packageType || '',
      departureScheduleId: b.departureScheduleId || '',
      departureLabel: b.departureLabel || '',
      requestedGroupSize: b.requestedGroupSize,
      customerMessage: b.customerMessage || '',
      priceSnapshot: b.priceSnapshot || null,
      currency: b.currency,
      status: b.status,
      sellerResponse: b.sellerResponse || '',
      rejectionReason: b.rejectionReason || '',
      respondedAt: b.respondedAt,
      cancelledAt: b.cancelledAt,
      createdAt: b.createdAt,
      listing: b.listingId
        ? {
            id: String(b.listingId._id),
            title: b.listingId.title,
            slug: b.listingId.slug,
            category: b.listingId.category,
          }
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

export async function getCustomerBookingRequestById({ bookingRequestId, customerId }) {
  const doc = await BookingRequest.findById(bookingRequestId)
    .populate('listingId', 'title slug category')
    .lean();

  if (!doc) {
    throw new AppError(404, 'BOOKING_REQUEST_NOT_FOUND', 'Booking request not found');
  }
  if (String(doc.customerId) !== String(customerId)) {
    throw new AppError(
      403,
      'BOOKING_REQUEST_FORBIDDEN',
      'You may only access your own booking requests'
    );
  }

  return {
    id: String(doc._id),
    requestedDate: doc.requestedDate,
    requestedEndDate: doc.requestedEndDate || null,
    packageType: doc.packageType || '',
    departureScheduleId: doc.departureScheduleId || '',
    departureLabel: doc.departureLabel || '',
    requestedGroupSize: doc.requestedGroupSize,
    customerMessage: doc.customerMessage || '',
    priceSnapshot: doc.priceSnapshot || null,
    currency: doc.currency,
    status: doc.status,
    sellerResponse: doc.sellerResponse || '',
    rejectionReason: doc.rejectionReason || '',
    respondedAt: doc.respondedAt,
    cancelledAt: doc.cancelledAt,
    createdAt: doc.createdAt,
    listing: doc.listingId
      ? {
          id: String(doc.listingId._id),
          title: doc.listingId.title,
          slug: doc.listingId.slug,
          category: doc.listingId.category,
        }
      : null,
  };
}

export async function createPersonalTripFromAcceptedBooking({
  bookingRequestId,
  customerId,
  userRole,
  requestId,
}) {
  const doc = await BookingRequest.findById(bookingRequestId).lean();
  if (!doc) {
    throw new AppError(404, 'BOOKING_REQUEST_NOT_FOUND', 'Booking request not found');
  }
  if (String(doc.customerId) !== String(customerId)) {
    throw new AppError(
      403,
      'BOOKING_REQUEST_FORBIDDEN',
      'You may only create a trip from your own booking requests'
    );
  }
  if (doc.status !== BOOKING_REQUEST_STATUSES.ACCEPTED) {
    throw new AppError(
      400,
      'BOOKING_NOT_ACCEPTED',
      'Only accepted booking requests can be converted into a personal trip'
    );
  }

  const listing = await MarketplaceListing.findById(doc.listingId).lean();
  if (!listing) {
    throw new AppError(404, 'LISTING_NOT_FOUND', 'Associated package listing was not found');
  }

  const start = new Date(doc.requestedDate);
  const durationDays = listing.packageDetails?.durationDays || listing.serviceDuration?.value || 1;
  const end = doc.requestedEndDate
    ? new Date(doc.requestedEndDate)
    : new Date(start.getTime() + Math.max(0, durationDays - 1) * 24 * 60 * 60 * 1000);

  const createdTrip = await createTrip({
    userId: customerId,
    userRole,
    payload: {
      title: listing.title,
      description: listing.shortDescription || '',
      destinationIds: listing.destinationId ? [String(listing.destinationId)] : [],
      startDate: start.toISOString(),
      endDate: end.toISOString(),
      travelerCount: doc.requestedGroupSize || 1,
      budget: {
        estimatedTotal: Number(doc.priceSnapshot?.amount || 0),
        currency: doc.currency || 'INR',
        allocationPreferences: [],
      },
    },
    requestId,
  });

  // Populate day titles & activities from package itinerary while preserving valid attraction coordinates and leaving custom activities unfabricated
  const pkgDays = listing.packageDetails?.itinerary || [];
  if (pkgDays.length > 0 && createdTrip?.id) {
    const allAttractionIds = [
      ...new Set(
        pkgDays.flatMap((d) => (d.attractionIds || []).map((id) => String(id)))
      ),
    ];
    const attractionDocs =
      allAttractionIds.length > 0
        ? await Attraction.find({ _id: { $in: allAttractionIds } }).lean()
        : [];
    const attractionById = new Map(attractionDocs.map((a) => [String(a._id), a]));

    const hasValidAttrCoords = (attr) =>
      typeof attr?.coordinates?.latitude === 'number' &&
      Number.isFinite(attr.coordinates.latitude) &&
      typeof attr?.coordinates?.longitude === 'number' &&
      Number.isFinite(attr.coordinates.longitude);

    const buildAttractionActivity = (attr, pkgDay, customTitle, orderIndex) => {
      const hasCoords = hasValidAttrCoords(attr);
      return {
        tripId: createdTrip.id,
        dayId: null, // assigned per targetDay below
        dayNumber: pkgDay.dayNumber,
        title: customTitle || attr.name,
        description: attr.shortDescription || pkgDay.description || '',
        activityType: 'ATTRACTION',
        attractionId: attr._id,
        destinationId: attr.destinationId || listing.destinationId || null,
        listingId: listing._id,
        locationName:
          [attr.name, attr.city, attr.stateProvince].filter(Boolean).join(', ') ||
          pkgDay.location ||
          '',
        coordinates: hasCoords
          ? { lat: attr.coordinates.latitude, lng: attr.coordinates.longitude }
          : { lat: null, lng: null },
        notes: pkgDay.providerNotes || '',
        coverImageUrl: attr.imageAssets?.[0]?.url || pkgDay.images?.[0]?.url || '',
        sourceSnapshot: {
          sourceType: 'ATTRACTION',
          title: attr.name,
          subtitle: attr.shortDescription || '',
          category: attr.category || '',
          slug: attr.slug || '',
          coverImageUrl: attr.imageAssets?.[0]?.url || '',
          disclaimer: '',
        },
        order: orderIndex,
        createdBy: customerId,
      };
    };

    const tripDays = await ItineraryDay.find({ tripId: createdTrip.id }).sort({ dayNumber: 1 });
    for (const pkgDay of pkgDays) {
      const targetDay = tripDays.find((d) => d.dayNumber === pkgDay.dayNumber);
      if (!targetDay) continue;
      if (pkgDay.title) targetDay.title = pkgDay.title;
      if (pkgDay.description) targetDay.description = pkgDay.description;
      await targetDay.save();

      const dayAttractions = (pkgDay.attractionIds || [])
        .map((id) => attractionById.get(String(id)))
        .filter(Boolean);
      const matchedAttrIds = new Set();
      const activities = pkgDay.activities || [];
      let orderCounter = 0;

      for (const actTitle of activities) {
        const lowerTitle = String(actTitle || '').toLowerCase();
        const matchedAttr = dayAttractions.find((attr) => {
          const aid = String(attr._id);
          if (matchedAttrIds.has(aid)) return false;
          const attrName = String(attr.name || '').toLowerCase();
          return attrName && (lowerTitle.includes(attrName) || attrName.includes(lowerTitle));
        });

        if (matchedAttr) {
          matchedAttrIds.add(String(matchedAttr._id));
          await ItineraryActivity.create({
            ...buildAttractionActivity(matchedAttr, pkgDay, actTitle, orderCounter),
            dayId: targetDay._id,
          });
          orderCounter += 1;
        } else {
          await ItineraryActivity.create({
            tripId: createdTrip.id,
            dayId: targetDay._id,
            dayNumber: targetDay.dayNumber,
            title: actTitle,
            description: pkgDay.description || '',
            activityType: 'CUSTOM',
            destinationId: listing.destinationId || null,
            listingId: listing._id,
            locationName: pkgDay.location || '',
            coordinates: { lat: null, lng: null },
            notes: pkgDay.providerNotes || '',
            coverImageUrl: pkgDay.images?.[0]?.url || '',
            sourceSnapshot: {
              sourceType: 'LISTING',
              title: listing.title,
              subtitle: pkgDay.description || '',
              country: listing.serviceLocation?.country || '',
              city: listing.serviceLocation?.city || '',
              category: listing.category || 'TRAVEL_PACKAGES',
              slug: listing.slug || '',
              coverImageUrl: pkgDay.images?.[0]?.url || listing.coverImage?.url || '',
              disclaimer: 'Included from provider package; confirm exact meeting point with provider.',
            },
            order: orderCounter,
            createdBy: customerId,
          });
          orderCounter += 1;
        }
      }

      for (const attr of dayAttractions) {
        if (matchedAttrIds.has(String(attr._id))) continue;
        await ItineraryActivity.create({
          ...buildAttractionActivity(attr, pkgDay, attr.name, orderCounter),
          dayId: targetDay._id,
        });
        orderCounter += 1;
      }

      if (orderCounter === 0 && (pkgDay.title || pkgDay.description)) {
        await ItineraryActivity.create({
          tripId: createdTrip.id,
          dayId: targetDay._id,
          dayNumber: targetDay.dayNumber,
          title: pkgDay.title || `Day ${pkgDay.dayNumber} Overview`,
          description: pkgDay.description || '',
          activityType: 'CUSTOM',
          destinationId: listing.destinationId || null,
          listingId: listing._id,
          locationName: pkgDay.location || '',
          coordinates: { lat: null, lng: null },
          notes: pkgDay.providerNotes || '',
          order: 0,
          createdBy: customerId,
        });
      }
    }
  }

  return { trip: createdTrip };
}

export async function cancelCustomerBookingRequest({ bookingRequestId, customerId }) {
  const doc = await BookingRequest.findById(bookingRequestId).populate('listingId', 'title');
  if (!doc) {
    throw new AppError(404, 'BOOKING_REQUEST_NOT_FOUND', 'Booking request not found');
  }
  if (String(doc.customerId) !== String(customerId)) {
    throw new AppError(
      403,
      'BOOKING_REQUEST_FORBIDDEN',
      'You may only cancel your own booking requests'
    );
  }
  if (doc.status !== BOOKING_REQUEST_STATUSES.PENDING) {
    throw new AppError(
      400,
      'INVALID_STATUS_TRANSITION',
      `Only PENDING booking requests may be cancelled (current: ${doc.status})`
    );
  }

  doc.status = BOOKING_REQUEST_STATUSES.CANCELLED;
  doc.cancelledAt = new Date();
  await doc.save();

  const listingTitle = doc.listingId?.title || 'Travel listing';
  await createNotification({
    userId: doc.sellerId,
    type: NOTIFICATION_TYPES.BOOKING_REQUEST_CANCELLED,
    title: 'Booking request cancelled by customer',
    message: `The customer cancelled their pending booking request for "${listingTitle}".`,
    entityType: 'BOOKING_REQUEST',
    entityId: String(doc._id),
    linkRoute: '/seller/bookings',
    dedupeKey: `booking_request_cancelled:${doc._id}`,
  });

  return getCustomerBookingRequestById({ bookingRequestId: doc._id, customerId });
}
