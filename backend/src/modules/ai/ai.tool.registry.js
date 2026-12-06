import { z } from 'zod';
import { Destination, DESTINATION_STATUSES } from '../destinations/destination.model.js';
import {
  listPublicDestinations,
  listSavedDestinations,
  removeSavedDestinationForUser,
  saveDestinationForUser,
} from '../destinations/destination.service.js';
import { Attraction } from '../travelData/models/attraction.model.js';
import { KNOWLEDGE_PUBLICATION_STATUSES } from '../travelData/models/provenance.schema.js';
import { normalizeBudgetRange, normalizeCurrencyAmount } from '../../utils/currency.js';
import {
  getAuthoritativeBudget,
  getFinancialSummary,
  listExpenses,
} from '../expenses/expense.service.js';
import { listPublicListings } from '../marketplace/marketplace.service.js';
import {
  findSimilarDestinations,
  recommendDestinations,
  retrieveDestinationInformation,
} from '../recommendations/recommendation.service.js';
import {
  applyItineraryOptimization,
  calculateRoute,
  calculateRouteMatrix,
  optimizeItinerary,
  optimizeMultiStopRoute,
  validateTripFeasibility,
} from '../routing/routing.service.js';
import {
  addActivity,
  deleteActivity,
  getItinerary,
  updateActivity,
  validateItinerary,
} from '../trips/itinerary.service.js';
import { ItineraryDay } from '../trips/itineraryDay.model.js';
import { loadTripWithAccess } from '../trips/trip.helpers.js';
import { TRIP_MEMBER_ROLES } from '../trips/trip.model.js';
import {
  createTrip,
  duplicateTrip,
  getTripDetails,
  listMyTrips,
  updateTrip,
} from '../trips/trip.service.js';
import {
  listDestinationBudgets,
  listDestinationGuides,
  listDestinationSampleItineraries,
  listPublicActivities,
  listPublicAttractions,
  listPublicDestinations as listPublicTravelDestinations,
} from '../travelData/travelData.service.js';
import { retrieveKnowledgeChunks } from './ai.retrieval.service.js';
import { getWeatherForecastFromProvider } from './providers/weather.provider.js';

const objectIdString = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Must be a valid 24-char ObjectId');

async function resolvePublishedDestinationRef({ destinationId, slug }) {
  const filter = { status: DESTINATION_STATUSES.PUBLISHED };
  if (destinationId) {
    filter._id = destinationId;
  } else if (slug) {
    filter.slug = String(slug).trim().toLowerCase();
  } else {
    return null;
  }
  const dest = await Destination.findOne(filter)
    .select('_id name slug country stateProvince activityTags budgetLevel indicativeBudget provenance')
    .lean();
  if (!dest) {
    throw new Error('Published destination not found.');
  }
  return dest;
}

const TOOLS = [
  // --- DESTINATION TOOLS ---
  {
    name: 'searchDestinations',
    description:
      'Search published Wanderwise destinations by keyword, category, country, activityTag, or budgetLevel.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({
      q: z.string().max(120).optional().default(''),
      category: z.string().max(40).optional(),
      country: z.string().max(60).optional(),
      activityTag: z.string().max(60).optional(),
      budgetLevel: z.enum(['BUDGET', 'MODERATE', 'LUXURY']).optional(),
      limit: z.coerce.number().int().min(1).max(20).optional().default(5),
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'Search query keyword' },
        category: { type: 'string', description: 'Destination category' },
        country: { type: 'string', description: 'Country filter' },
        activityTag: { type: 'string', description: 'Activity tag slug such as trekking or heritage-exploration' },
        budgetLevel: { type: 'string', enum: ['BUDGET', 'MODERATE', 'LUXURY'] },
        limit: { type: 'integer', description: 'Max results (1-20)' },
      },
    },
    execute: async ({ args }) => {
      if (args.activityTag || args.budgetLevel) {
        return listPublicTravelDestinations({
          q: args.q,
          category: args.category,
          country: args.country,
          activity: args.activityTag,
          budgetLevel: args.budgetLevel,
          limit: args.limit,
        });
      }
      return listPublicDestinations(args);
    },
  },
  {
    name: 'getDestinationDetails',
    description: 'Retrieve verified destination information by slug or destination ID.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({ slugOrId: z.string().min(1).max(120) }),
    jsonSchema: {
      type: 'object',
      properties: { slugOrId: { type: 'string', description: 'Destination slug or ObjectId' } },
      required: ['slugOrId'],
    },
    execute: async ({ args }) => retrieveDestinationInformation({ slugOrId: args.slugOrId }),
  },
  {
    name: 'getDestinationAttractions',
    description: 'Retrieve published attractions and verified attraction imagery for a destination.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({
      destinationId: objectIdString.optional(),
      slug: z.string().max(160).optional(),
      category: z.string().max(40).optional(),
      activityTag: z.string().max(80).optional(),
      limit: z.coerce.number().int().min(1).max(15).optional().default(5),
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        destinationId: { type: 'string', description: 'Optional destination ObjectId' },
        slug: { type: 'string', description: 'Optional destination slug' },
        category: { type: 'string' },
        activityTag: { type: 'string' },
        limit: { type: 'integer', description: 'Max attractions (1-15)' },
      },
    },
    execute: async ({ args }) => {
      let resolvedDestId = args.destinationId;
      let resolvedDest = null;
      if (!resolvedDestId && args.slug) {
        resolvedDest = await resolvePublishedDestinationRef({ slug: args.slug });
        resolvedDestId = String(resolvedDest._id);
      } else if (resolvedDestId) {
        resolvedDest = await resolvePublishedDestinationRef({ destinationId: resolvedDestId });
      }
      const res = await listPublicAttractions({
        destinationId: resolvedDestId,
        category: args.category,
        activity: args.activityTag,
        limit: args.limit,
      });
      return {
        ...res,
        destination: resolvedDest
          ? { id: String(resolvedDest._id), name: resolvedDest.name, slug: resolvedDest.slug }
          : null,
      };
    },
  },
  {
    name: 'listDestinationAttractions',
    description:
      'List published attractions belonging to a published destination with categories, activity tags, durations, and verification metadata.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({
      destinationId: objectIdString.optional(),
      slug: z.string().max(160).optional(),
      category: z.string().max(40).optional(),
      activityTag: z.string().max(80).optional(),
      limit: z.coerce.number().int().min(1).max(20).optional().default(8),
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        destinationId: { type: 'string', description: 'Published destination ObjectId' },
        slug: { type: 'string', description: 'Published destination slug' },
        category: { type: 'string', description: 'Optional attraction category filter' },
        activityTag: { type: 'string', description: 'Optional activity tag filter' },
        limit: { type: 'integer', description: 'Max attractions (1-20)' },
      },
    },
    execute: async ({ args }) => {
      let resolvedDest = null;
      if (args.destinationId || args.slug) {
        resolvedDest = await resolvePublishedDestinationRef({
          destinationId: args.destinationId,
          slug: args.slug,
        });
      }
      const res = await listPublicAttractions({
        destinationId: resolvedDest ? String(resolvedDest._id) : undefined,
        category: args.category,
        activity: args.activityTag,
        limit: args.limit,
      });
      return {
        ...res,
        destination: resolvedDest
          ? { id: String(resolvedDest._id), name: resolvedDest.name, slug: resolvedDest.slug }
          : null,
      };
    },
  },
  {
    name: 'listDestinationActivities',
    description:
      'List active curated activities and activity taxonomy, optionally scoped to a published destination.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({
      destinationId: objectIdString.optional(),
      slug: z.string().max(160).optional(),
      category: z.string().max(40).optional(),
      q: z.string().max(80).optional(),
      limit: z.coerce.number().int().min(1).max(25).optional().default(12),
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        destinationId: { type: 'string' },
        slug: { type: 'string' },
        category: { type: 'string' },
        q: { type: 'string' },
        limit: { type: 'integer' },
      },
    },
    execute: async ({ args }) => {
      const resolvedDest =
        args.destinationId || args.slug
          ? await resolvePublishedDestinationRef({
              destinationId: args.destinationId,
              slug: args.slug,
            })
          : null;
      const { items } = await listPublicActivities();
      let filtered = items;

      let destTagSet = null;
      if (resolvedDest) {
        const destAttrTags = await Attraction.find({
          destinationId: resolvedDest._id,
          publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
        }).distinct('activityTags');
        destTagSet = new Set(
          [...(resolvedDest.activityTags || []), ...destAttrTags]
            .map((t) => String(t).trim().toLowerCase())
            .filter(Boolean)
        );
        const matching = filtered.filter((a) => destTagSet.has(String(a.key).toLowerCase()));
        filtered = matching;
      }

      if (args.category) {
        const catUpper = String(args.category).trim().toUpperCase();
        filtered = filtered.filter((a) => String(a.category).toUpperCase() === catUpper);
      }
      if (args.q) {
        const ql = String(args.q).trim().toLowerCase();
        filtered = filtered.filter(
          (a) =>
            a.name.toLowerCase().includes(ql) ||
            a.key.toLowerCase().includes(ql) ||
            a.description.toLowerCase().includes(ql)
        );
      }

      return {
        destination: resolvedDest
          ? {
              id: String(resolvedDest._id),
              name: resolvedDest.name,
              slug: resolvedDest.slug,
              activityTags: resolvedDest.activityTags || [],
            }
          : null,
        items: filtered.slice(0, args.limit),
        total: filtered.length,
      };
    },
  },
  {
    name: 'listDestinationGuides',
    description:
      'Retrieve published destination travel guides including preparation tips, local transport, safety, accessibility, and seasonal notes.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({
      destinationId: objectIdString.optional(),
      slug: z.string().max(160).optional(),
      category: z.string().max(60).optional(),
      limit: z.coerce.number().int().min(1).max(15).optional().default(6),
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        destinationId: { type: 'string' },
        slug: { type: 'string' },
        category: { type: 'string' },
        limit: { type: 'integer' },
      },
    },
    execute: async ({ args }) => {
      if (!args.destinationId && !args.slug) {
        throw new Error('Either destinationId or slug is required to look up destination guides.');
      }
      const dest = await resolvePublishedDestinationRef({
        destinationId: args.destinationId,
        slug: args.slug,
      });
      const { items } = await listDestinationGuides(String(dest._id));
      const filtered = args.category
        ? items.filter((g) => g.category === String(args.category).toUpperCase())
        : items;
      return {
        destination: { id: String(dest._id), name: dest.name, slug: dest.slug },
        items: filtered.slice(0, args.limit),
      };
    },
  },
  {
    name: 'listDestinationBudgets',
    description:
      'Retrieve indicative planning budget estimates (DestinationBudget and Destination indicativeBudget) with explicit isEstimate disclosure and safe currency normalization.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({
      destinationId: objectIdString.optional(),
      slug: z.string().max(160).optional(),
      budgetLevel: z.enum(['BUDGET', 'MODERATE', 'LUXURY']).optional(),
      currency: z.string().trim().min(3).max(3).optional(),
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        destinationId: { type: 'string' },
        slug: { type: 'string' },
        budgetLevel: { type: 'string', enum: ['BUDGET', 'MODERATE', 'LUXURY'] },
        currency: { type: 'string', description: 'Optional 3-letter currency code for estimate conversion' },
      },
    },
    execute: async ({ args }) => {
      if (!args.destinationId && !args.slug) {
        throw new Error('Either destinationId or slug is required to look up destination budgets.');
      }
      const dest = await resolvePublishedDestinationRef({
        destinationId: args.destinationId,
        slug: args.slug,
      });
      const { items } = await listDestinationBudgets(String(dest._id));
      const targetCurrency = args.currency ? String(args.currency).toUpperCase() : null;
      let filtered = args.budgetLevel
        ? items.filter((b) => b.budgetLevel === args.budgetLevel)
        : items;

      filtered = filtered.map((b) => {
        if (!targetCurrency || targetCurrency === b.currency) return b;
        const conv = normalizeCurrencyAmount({
          amount: b.dailyTotalEstimate,
          fromCurrency: b.currency,
          toCurrency: targetCurrency,
        });
        return {
          ...b,
          normalizedEstimate: conv.available
            ? {
                currency: targetCurrency,
                dailyTotalEstimate: conv.convertedAmount,
                rate: conv.rate,
                isApproximateReferenceRate: conv.isApproximateReferenceRate,
                note: conv.note,
              }
            : {
                currency: targetCurrency,
                dailyTotalEstimate: null,
                available: false,
                reason: conv.reason,
                note: conv.note,
              },
        };
      });

      let indicativeNormalized = null;
      if (targetCurrency && dest.indicativeBudget?.maxPerDay != null) {
        indicativeNormalized = normalizeBudgetRange({
          minAmount: dest.indicativeBudget.minPerDay,
          maxAmount: dest.indicativeBudget.maxPerDay,
          fromCurrency: dest.indicativeBudget.currency || 'USD',
          toCurrency: targetCurrency,
        });
      }

      return {
        destination: {
          id: String(dest._id),
          name: dest.name,
          slug: dest.slug,
          budgetLevel: dest.budgetLevel || '',
          indicativeBudget: dest.indicativeBudget || null,
          indicativeBudgetNormalized: indicativeNormalized,
        },
        items: filtered,
        isEstimate: true,
      };
    },
  },
  {
    name: 'listDestinationSampleItineraries',
    description:
      'Retrieve published curated sample itineraries with day-by-day plans, duration, activity tags, and budget level for a destination.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({
      destinationId: objectIdString.optional(),
      slug: z.string().max(160).optional(),
      budgetLevel: z.enum(['BUDGET', 'MODERATE', 'LUXURY']).optional(),
      maxDays: z.coerce.number().int().min(1).max(60).optional(),
      limit: z.coerce.number().int().min(1).max(10).optional().default(5),
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        destinationId: { type: 'string' },
        slug: { type: 'string' },
        budgetLevel: { type: 'string', enum: ['BUDGET', 'MODERATE', 'LUXURY'] },
        maxDays: { type: 'integer' },
        limit: { type: 'integer' },
      },
    },
    execute: async ({ args }) => {
      if (!args.destinationId && !args.slug) {
        throw new Error('Either destinationId or slug is required to look up sample itineraries.');
      }
      const dest = await resolvePublishedDestinationRef({
        destinationId: args.destinationId,
        slug: args.slug,
      });
      const { items } = await listDestinationSampleItineraries(String(dest._id));
      let filtered = items;
      if (args.budgetLevel) {
        filtered = filtered.filter((it) => it.budgetLevel === args.budgetLevel);
      }
      if (args.maxDays) {
        filtered = filtered.filter((it) => Number(it.durationDays || 0) <= args.maxDays);
      }
      return {
        destination: { id: String(dest._id), name: dest.name, slug: dest.slug },
        items: filtered.slice(0, args.limit),
      };
    },
  },
  {
    name: 'recommendDestinations',
    description:
      'Get personalized or cold-start destination recommendations using verified travel knowledge, activity tags, normalized budgets, and the Wanderwise recommendation engine.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'ALGORITHMIC_ESTIMATE',
    inputSchema: z.object({
      category: z.string().max(40).optional(),
      style: z.string().max(40).optional(),
      activityTag: z.string().max(80).optional(),
      budgetLevel: z.enum(['BUDGET', 'MODERATE', 'LUXURY']).optional(),
      maxBudgetPerDay: z.coerce.number().positive().optional(),
      currency: z.string().trim().min(3).max(3).optional(),
      limit: z.coerce.number().int().min(1).max(12).optional().default(5),
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        category: { type: 'string' },
        style: { type: 'string' },
        activityTag: { type: 'string' },
        budgetLevel: { type: 'string', enum: ['BUDGET', 'MODERATE', 'LUXURY'] },
        maxBudgetPerDay: { type: 'number' },
        currency: { type: 'string' },
        limit: { type: 'integer' },
      },
    },
    execute: async ({ args, user }) =>
      recommendDestinations({
        userId: user.id,
        query: {
          category: args.category,
          style: args.style,
          activityTag: args.activityTag,
          budgetLevel: args.budgetLevel,
          maxBudget: args.maxBudgetPerDay,
          currency: args.currency ? args.currency.toUpperCase() : undefined,
          limit: args.limit,
        },
      }),
  },
  {
    name: 'findSimilarDestinations',
    description: 'Find destinations similar to a published destination ID.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'ALGORITHMIC_ESTIMATE',
    inputSchema: z.object({
      destinationId: objectIdString,
      limit: z.coerce.number().int().min(1).max(10).optional().default(5),
    }),
    jsonSchema: {
      type: 'object',
      properties: { destinationId: { type: 'string' }, limit: { type: 'integer' } },
      required: ['destinationId'],
    },
    execute: async ({ args }) =>
      findSimilarDestinations({ destinationId: args.destinationId, limit: args.limit }),
  },
  {
    name: 'getSavedDestinations',
    description: 'List the authenticated user saved destinations.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({ limit: z.coerce.number().int().min(1).max(20).optional().default(10) }),
    jsonSchema: { type: 'object', properties: { limit: { type: 'integer' } } },
    execute: async ({ args, user }) => listSavedDestinations({ userId: user.id, limit: args.limit }),
  },
  {
    name: 'saveDestination',
    description: 'Save a destination to the user bookmark list (requires confirmation).',
    category: 'WRITE',
    requiresConfirmation: true,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({ destinationId: objectIdString }),
    jsonSchema: {
      type: 'object',
      properties: { destinationId: { type: 'string' } },
      required: ['destinationId'],
    },
    describeProposal: (args) => ({
      title: 'Save Destination',
      summary: `Save destination ${args.destinationId} to your Saved Places.`,
    }),
    execute: async ({ args, user }) =>
      saveDestinationForUser({ userId: user.id, destinationId: args.destinationId }),
  },
  {
    name: 'removeSavedDestination',
    description: 'Remove a destination from Saved Places (requires confirmation).',
    category: 'WRITE',
    requiresConfirmation: true,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({ destinationId: objectIdString }),
    jsonSchema: {
      type: 'object',
      properties: { destinationId: { type: 'string' } },
      required: ['destinationId'],
    },
    describeProposal: (args) => ({
      title: 'Remove Saved Destination',
      summary: `Remove destination ${args.destinationId} from your Saved Places.`,
    }),
    execute: async ({ args, user }) =>
      removeSavedDestinationForUser({ userId: user.id, destinationId: args.destinationId }),
  },

  // --- TRIP TOOLS ---
  {
    name: 'getUserTrips',
    description: 'List trips belonging to or shared with the authenticated user.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({
      status: z.enum(['PLANNING', 'UPCOMING', 'ACTIVE', 'COMPLETED', 'ARCHIVED']).optional(),
      limit: z.coerce.number().int().min(1).max(20).optional().default(10),
    }),
    jsonSchema: {
      type: 'object',
      properties: { status: { type: 'string' }, limit: { type: 'integer' } },
    },
    execute: async ({ args, user }) => listMyTrips({ userId: user.id, query: args }),
  },
  {
    name: 'getTripDetails',
    description: 'Retrieve full details of a trip the user is authorized to view.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({ tripId: objectIdString }),
    jsonSchema: {
      type: 'object',
      properties: { tripId: { type: 'string' } },
      required: ['tripId'],
    },
    execute: async ({ args, user }) => getTripDetails({ tripId: args.tripId, userId: user.id }),
  },
  {
    name: 'createTrip',
    description: 'Propose creating a new Wanderwise trip (requires confirmation).',
    category: 'WRITE',
    requiresConfirmation: true,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({
      title: z.string().min(2).max(120),
      startDate: z.string().min(8),
      endDate: z.string().min(8),
      travelersCount: z.coerce.number().int().min(1).max(50).optional().default(1),
      budgetTotal: z.coerce.number().min(0).optional().default(0),
      budgetCurrency: z.string().length(3).optional().default('USD'),
      description: z.string().max(1000).optional().default(''),
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        startDate: { type: 'string', description: 'YYYY-MM-DD' },
        endDate: { type: 'string', description: 'YYYY-MM-DD' },
        travelersCount: { type: 'integer' },
        budgetTotal: { type: 'number' },
        budgetCurrency: { type: 'string' },
        description: { type: 'string' },
      },
      required: ['title', 'startDate', 'endDate'],
    },
    describeProposal: (args) => ({
      title: `Create Trip: ${args.title}`,
      summary: `Create trip "${args.title}" from ${args.startDate} to ${args.endDate} for ${args.travelersCount || 1} traveler(s) with budget ${args.budgetCurrency || 'USD'} ${args.budgetTotal ?? 0}.`,
    }),
    execute: async ({ args, user, requestId }) =>
      createTrip({
        userId: user.id,
        userRole: user.role,
        requestId,
        payload: {
          title: args.title,
          startDate: args.startDate,
          endDate: args.endDate,
          travelersCount: args.travelersCount,
          description: args.description,
          budget: { total: args.budgetTotal ?? 0, currency: args.budgetCurrency || 'USD' },
        },
      }),
  },
  {
    name: 'updateTrip',
    description: 'Propose updating an existing trip (requires OWNER/EDITOR and confirmation).',
    category: 'WRITE',
    requiresConfirmation: true,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({
      tripId: objectIdString,
      title: z.string().min(2).max(120).optional(),
      travelersCount: z.coerce.number().int().min(1).max(50).optional(),
      description: z.string().max(1000).optional(),
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        tripId: { type: 'string' },
        title: { type: 'string' },
        travelersCount: { type: 'integer' },
        description: { type: 'string' },
      },
      required: ['tripId'],
    },
    preAuthorize: async ({ args, user }) =>
      loadTripWithAccess(args.tripId, user.id, [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR]),
    describeProposal: (args) => ({
      title: 'Update Trip Details',
      summary: `Update trip ${args.tripId}${args.title ? ` title to "${args.title}"` : ''}.`,
    }),
    execute: async ({ args, user, requestId }) => {
      const { tripId, ...payload } = args;
      return updateTrip({ tripId, userId: user.id, userRole: user.role, payload, requestId });
    },
  },
  {
    name: 'duplicateTrip',
    description: 'Propose duplicating an authorized trip (requires confirmation).',
    category: 'WRITE',
    requiresConfirmation: true,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({ tripId: objectIdString }),
    jsonSchema: { type: 'object', properties: { tripId: { type: 'string' } }, required: ['tripId'] },
    preAuthorize: async ({ args, user }) => loadTripWithAccess(args.tripId, user.id),
    describeProposal: (args) => ({
      title: 'Duplicate Trip',
      summary: `Create a copy of trip ${args.tripId}.`,
    }),
    execute: async ({ args, user, requestId }) =>
      duplicateTrip({ tripId: args.tripId, userId: user.id, userRole: user.role, requestId }),
  },

  // --- ITINERARY TOOLS ---
  {
    name: 'getItinerary',
    description: 'Get the day-by-day itinerary for a trip.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({ tripId: objectIdString }),
    jsonSchema: { type: 'object', properties: { tripId: { type: 'string' } }, required: ['tripId'] },
    execute: async ({ args, user }) => getItinerary({ tripId: args.tripId, userId: user.id }),
  },
  {
    name: 'validateItinerary',
    description: 'Check itinerary scheduling conflicts and day consistency.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({ tripId: objectIdString }),
    jsonSchema: { type: 'object', properties: { tripId: { type: 'string' } }, required: ['tripId'] },
    execute: async ({ args, user }) => validateItinerary({ tripId: args.tripId, userId: user.id }),
  },
  {
    name: 'optimizeItinerary',
    description: 'Preview itinerary day optimization without applying changes yet.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'ALGORITHMIC_ESTIMATE',
    inputSchema: z.object({
      tripId: objectIdString,
      dayId: objectIdString.optional(),
    }),
    jsonSchema: {
      type: 'object',
      properties: { tripId: { type: 'string' }, dayId: { type: 'string' } },
      required: ['tripId'],
    },
    execute: async ({ args, user }) => {
      await loadTripWithAccess(args.tripId, user.id);
      let dayId = args.dayId;
      if (!dayId) {
        const firstDay = await ItineraryDay.findOne({ tripId: args.tripId })
          .sort({ dayNumber: 1 })
          .lean();
        if (!firstDay) {
          return { tripId: args.tripId, dayId: null, optimizedActivities: [], message: 'No itinerary days found.' };
        }
        dayId = String(firstDay._id);
      }
      return optimizeItinerary({ tripId: args.tripId, userId: user.id, dayId });
    },
  },
  {
    name: 'applyItineraryOptimization',
    description: 'Apply an optimized activity order to a trip itinerary day (requires OWNER/EDITOR and confirmation).',
    category: 'WRITE',
    requiresConfirmation: true,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({
      tripId: objectIdString,
      dayId: objectIdString,
      orderedActivityIds: z.array(objectIdString).min(1),
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        tripId: { type: 'string' },
        dayId: { type: 'string' },
        orderedActivityIds: { type: 'array', items: { type: 'string' } },
      },
      required: ['tripId', 'dayId', 'orderedActivityIds'],
    },
    preAuthorize: async ({ args, user }) =>
      loadTripWithAccess(args.tripId, user.id, [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR]),
    describeProposal: (args) => ({
      title: 'Apply Optimized Itinerary Order',
      summary: `Reorder ${args.orderedActivityIds.length} activities on day ${args.dayId} of trip ${args.tripId}.`,
    }),
    execute: async ({ args, user, requestId }) =>
      applyItineraryOptimization({
        tripId: args.tripId,
        dayId: args.dayId,
        userId: user.id,
        userRole: user.role,
        orderedActivityIds: args.orderedActivityIds,
        requestId,
      }),
  },
  {
    name: 'addItineraryActivity',
    description: 'Propose adding an activity to an itinerary day (requires confirmation).',
    category: 'WRITE',
    requiresConfirmation: true,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({
      tripId: objectIdString,
      dayId: objectIdString,
      title: z.string().min(2).max(160),
      category: z.string().max(40).optional().default('SIGHTSEEING'),
      startTime: z.string().max(10).optional(),
      durationMinutes: z.coerce.number().int().min(5).max(1440).optional().default(60),
      notes: z.string().max(500).optional().default(''),
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        tripId: { type: 'string' },
        dayId: { type: 'string' },
        title: { type: 'string' },
        category: { type: 'string' },
        startTime: { type: 'string' },
        durationMinutes: { type: 'integer' },
        notes: { type: 'string' },
      },
      required: ['tripId', 'dayId', 'title'],
    },
    preAuthorize: async ({ args, user }) =>
      loadTripWithAccess(args.tripId, user.id, [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR]),
    describeProposal: (args) => ({
      title: `Add Activity: ${args.title}`,
      summary: `Add "${args.title}" (${args.durationMinutes || 60} mins) to day ${args.dayId}.`,
    }),
    execute: async ({ args, user }) => {
      const { tripId, ...payload } = args;
      return addActivity({ tripId, userId: user.id, payload });
    },
  },
  {
    name: 'updateItineraryActivity',
    description: 'Propose updating an itinerary activity (requires confirmation).',
    category: 'WRITE',
    requiresConfirmation: true,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({
      tripId: objectIdString,
      activityId: objectIdString,
      title: z.string().min(2).max(160).optional(),
      notes: z.string().max(500).optional(),
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        tripId: { type: 'string' },
        activityId: { type: 'string' },
        title: { type: 'string' },
        notes: { type: 'string' },
      },
      required: ['tripId', 'activityId'],
    },
    preAuthorize: async ({ args, user }) =>
      loadTripWithAccess(args.tripId, user.id, [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR]),
    describeProposal: (args) => ({
      title: 'Update Itinerary Activity',
      summary: `Update activity ${args.activityId} on trip ${args.tripId}.`,
    }),
    execute: async ({ args, user }) => {
      const { tripId, activityId, ...payload } = args;
      return updateActivity({ tripId, activityId, userId: user.id, payload });
    },
  },
  {
    name: 'removeItineraryActivity',
    description: 'Propose removing an activity from an itinerary (requires confirmation).',
    category: 'WRITE',
    requiresConfirmation: true,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({ tripId: objectIdString, activityId: objectIdString }),
    jsonSchema: {
      type: 'object',
      properties: { tripId: { type: 'string' }, activityId: { type: 'string' } },
      required: ['tripId', 'activityId'],
    },
    preAuthorize: async ({ args, user }) =>
      loadTripWithAccess(args.tripId, user.id, [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR]),
    describeProposal: (args) => ({
      title: 'Remove Itinerary Activity',
      summary: `Remove activity ${args.activityId} from trip ${args.tripId}.`,
    }),
    execute: async ({ args, user }) =>
      deleteActivity({ tripId: args.tripId, activityId: args.activityId, userId: user.id }),
  },

  // --- ROUTE & FEASIBILITY TOOLS ---
  {
    name: 'calculateRoute',
    description: 'Calculate distance and travel time between coordinate points using the Phase 6 routing provider.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'ALGORITHMIC_ESTIMATE',
    inputSchema: z.object({
      points: z.array(z.object({ lat: z.number(), lng: z.number(), label: z.string().optional() })).min(2),
      mode: z.enum(['DRIVING', 'WALKING', 'CYCLING']).optional().default('DRIVING'),
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        points: {
          type: 'array',
          items: {
            type: 'object',
            properties: { lat: { type: 'number' }, lng: { type: 'number' }, label: { type: 'string' } },
            required: ['lat', 'lng'],
          },
        },
        mode: { type: 'string' },
      },
      required: ['points'],
    },
    execute: async ({ args }) => calculateRoute({ points: args.points, mode: args.mode }),
  },
  {
    name: 'calculateRouteMatrix',
    description: 'Calculate pairwise distance/duration matrix across coordinates.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'ALGORITHMIC_ESTIMATE',
    inputSchema: z.object({
      locations: z.array(z.object({ lat: z.number(), lng: z.number() })).min(2),
      mode: z.enum(['DRIVING', 'WALKING', 'CYCLING']).optional().default('DRIVING'),
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        locations: {
          type: 'array',
          items: { type: 'object', properties: { lat: { type: 'number' }, lng: { type: 'number' } } },
        },
        mode: { type: 'string' },
      },
      required: ['locations'],
    },
    execute: async ({ args }) =>
      calculateRouteMatrix({ locations: args.locations, mode: args.mode }),
  },
  {
    name: 'optimizeMultiStopRoute',
    description: 'Optimize multi-stop order using Phase 6 nearest-neighbor + 2-opt optimizer.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'ALGORITHMIC_ESTIMATE',
    inputSchema: z.object({
      tripId: objectIdString,
      stops: z
        .array(z.object({ name: z.string().optional(), lat: z.number(), lng: z.number() }))
        .min(2),
      mode: z.enum(['DRIVING', 'WALKING', 'CYCLING']).optional().default('DRIVING'),
      fixedStart: z.boolean().optional().default(true),
      fixedEnd: z.boolean().optional().default(false),
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        tripId: { type: 'string' },
        stops: { type: 'array', items: { type: 'object' } },
        mode: { type: 'string' },
        fixedStart: { type: 'boolean' },
        fixedEnd: { type: 'boolean' },
      },
      required: ['tripId', 'stops'],
    },
    execute: async ({ args, user }) =>
      optimizeMultiStopRoute({
        tripId: args.tripId,
        userId: user.id,
        stops: args.stops,
        mode: args.mode,
        fixedStart: args.fixedStart,
        fixedEnd: args.fixedEnd,
      }),
  },
  {
    name: 'getRouteFeasibility',
    description: 'Evaluate trip schedule, destination metadata, distance, and Phase 5 budget feasibility.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'ALGORITHMIC_ESTIMATE',
    inputSchema: z.object({ tripId: objectIdString }),
    jsonSchema: { type: 'object', properties: { tripId: { type: 'string' } }, required: ['tripId'] },
    execute: async ({ args, user }) =>
      validateTripFeasibility({ tripId: args.tripId, userId: user.id }),
  },

  // --- BUDGET & EXPENSE TOOLS ---
  {
    name: 'getTripBudget',
    description: 'Retrieve authoritative trip budget and remaining balance from Phase 5.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({ tripId: objectIdString }),
    jsonSchema: { type: 'object', properties: { tripId: { type: 'string' } }, required: ['tripId'] },
    execute: async ({ args, user }) =>
      getAuthoritativeBudget({ tripId: args.tripId, userId: user.id }),
  },
  {
    name: 'getTripExpenses',
    description: 'List recorded trip expenses for an authorized trip.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({ tripId: objectIdString }),
    jsonSchema: { type: 'object', properties: { tripId: { type: 'string' } }, required: ['tripId'] },
    execute: async ({ args, user }) =>
      listExpenses({ tripId: args.tripId, userId: user.id, query: { limit: 20 } }),
  },
  {
    name: 'analyzeTripSpending',
    description: 'Retrieve full financial summary, category breakdown, group balances, suggested settlements, and budget intelligence.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({ tripId: objectIdString }),
    jsonSchema: { type: 'object', properties: { tripId: { type: 'string' } }, required: ['tripId'] },
    execute: async ({ args, user }) => getFinancialSummary({ tripId: args.tripId, userId: user.id }),
  },

  // --- EXTERNAL & RAG KNOWLEDGE TOOLS ---
  {
    name: 'getWeatherForecast',
    description: 'Retrieve current weather and multi-day forecast for coordinates via Open-Meteo (or configured adapter).',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'EXTERNAL_API',
    inputSchema: z.object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      locationName: z.string().max(120).optional().default(''),
      days: z.coerce.number().int().min(1).max(7).optional().default(5),
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        latitude: { type: 'number' },
        longitude: { type: 'number' },
        locationName: { type: 'string' },
        days: { type: 'integer' },
      },
      required: ['latitude', 'longitude'],
    },
    execute: async ({ args }) => getWeatherForecastFromProvider(args),
  },
  {
    name: 'searchAccommodationListings',
    description: 'Search published Wanderwise marketplace listings for accommodations, tours, or travel services.',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'WANDERWISE_INTERNAL',
    inputSchema: z.object({
      q: z.string().max(120).optional().default(''),
      category: z.string().max(40).optional(),
      limit: z.coerce.number().int().min(1).max(15).optional().default(5),
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        q: { type: 'string' },
        category: { type: 'string' },
        limit: { type: 'integer' },
      },
    },
    execute: async ({ args }) => listPublicListings(args),
  },
  {
    name: 'searchTravelInformation',
    description: 'Retrieve grounded knowledge chunks from Wanderwise documentation and published destination guides (RAG).',
    category: 'READ',
    requiresConfirmation: false,
    sourceType: 'RAG_KNOWLEDGE',
    inputSchema: z.object({
      query: z.string().min(2).max(200),
      category: z.string().max(60).optional(),
      limit: z.coerce.number().int().min(1).max(8).optional().default(4),
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        category: { type: 'string' },
        limit: { type: 'integer' },
      },
      required: ['query'],
    },
    execute: async ({ args }) =>
      retrieveKnowledgeChunks({
        query: args.query,
        category: args.category || null,
        limit: args.limit,
        isAuthenticated: true,
      }),
  },
];

const TOOL_MAP = new Map(TOOLS.map((t) => [t.name, t]));

export function getRegisteredTool(name) {
  return TOOL_MAP.get(name) || null;
}

export function listRegisteredTools() {
  return TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    category: t.category,
    requiresConfirmation: t.requiresConfirmation,
    sourceType: t.sourceType,
    jsonSchema: t.jsonSchema,
  }));
}
