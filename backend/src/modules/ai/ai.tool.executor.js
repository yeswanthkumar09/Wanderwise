import { AppError } from '../../utils/AppError.js';
import { Destination, DESTINATION_STATUSES } from '../destinations/destination.model.js';
import { filterPublicMediaItems, sanitizePublicCoverImage } from '../destinations/mediaItem.schema.js';
import { Attraction } from '../travelData/models/attraction.model.js';
import { KNOWLEDGE_PUBLICATION_STATUSES } from '../travelData/models/provenance.schema.js';
import { AIActionProposal, AI_ACTION_STATUSES } from './ai.actionProposal.model.js';
import { AIConversation } from './ai.conversation.model.js';
import {
  canonicalizeActionPayload,
  computeActionPayloadHash,
  redactSensitiveData,
} from './ai.guardrails.service.js';
import { AIMessage, AI_MESSAGE_ROLES } from './ai.message.model.js';
import { getRegisteredTool } from './ai.tool.registry.js';
import { AIToolExecution } from './ai.toolExecution.model.js';

const ACTION_EXPIRY_MS = 30 * 60 * 1000;

/**
 * Validates and executes a single proposed tool call.
 * Write tools are NEVER executed directly here: they create a hash-bound AIActionProposal.
 */
export async function executeRegisteredToolCall({
  toolName,
  rawArguments,
  user,
  conversationId,
  requestId,
}) {
  const startedAt = Date.now();
  const tool = getRegisteredTool(toolName);

  if (!tool) {
    await AIToolExecution.create({
      conversationId,
      userId: user.id,
      toolName: String(toolName || 'unknown').slice(0, 80),
      category: 'READ',
      status: 'REJECTED',
      durationMs: Date.now() - startedAt,
      errorCode: 'UNKNOWN_TOOL',
    });
    return {
      ok: false,
      status: 'REJECTED',
      error: `Tool "${toolName}" is not registered.`,
      sources: [],
      structuredBlock: null,
      actionProposal: null,
    };
  }

  const parsed = tool.inputSchema.safeParse(rawArguments || {});
  if (!parsed.success) {
    await AIToolExecution.create({
      conversationId,
      userId: user.id,
      toolName: tool.name,
      category: tool.category,
      status: 'REJECTED',
      durationMs: Date.now() - startedAt,
      errorCode: 'INVALID_TOOL_ARGUMENTS',
    });
    return {
      ok: false,
      status: 'REJECTED',
      error: `Invalid arguments for ${tool.name}: ${parsed.error.issues.map((i) => i.message).join('; ')}`,
      sources: [],
      structuredBlock: null,
      actionProposal: null,
    };
  }

  const args = parsed.data;

  // Write operations require explicit user confirmation and pre-authorization
  if (tool.requiresConfirmation) {
    try {
      if (typeof tool.preAuthorize === 'function') {
        await tool.preAuthorize({ args, user });
      }
    } catch (err) {
      await AIToolExecution.create({
        conversationId,
        userId: user.id,
        toolName: tool.name,
        category: 'WRITE',
        status: 'REJECTED',
        durationMs: Date.now() - startedAt,
        errorCode: err?.code || 'AUTHORIZATION_DENIED',
      });
      return {
        ok: false,
        status: 'REJECTED',
        error: err?.message || 'Not authorized to propose this operation.',
        sources: [],
        structuredBlock: null,
        actionProposal: null,
      };
    }

    const meta = tool.describeProposal ? tool.describeProposal(args) : {
      title: `Confirm ${tool.name}`,
      summary: `Execute ${tool.name} with validated parameters.`,
    };
    const persistedArguments = canonicalizeActionPayload(args);
    const payloadHash = computeActionPayloadHash({
      userId: user.id,
      toolName: tool.name,
      argumentsObj: persistedArguments,
    });

    const proposal = await AIActionProposal.create({
      conversationId,
      userId: user.id,
      toolName: tool.name,
      title: meta.title,
      summary: meta.summary,
      arguments: persistedArguments,
      payloadHash,
      status: AI_ACTION_STATUSES.PENDING,
      expiresAt: new Date(Date.now() + ACTION_EXPIRY_MS),
    });

    await AIToolExecution.create({
      conversationId,
      userId: user.id,
      toolName: tool.name,
      category: 'WRITE',
      status: 'PENDING_CONFIRMATION',
      durationMs: Date.now() - startedAt,
      sourceType: tool.sourceType,
    });

    return {
      ok: true,
      status: 'PENDING_CONFIRMATION',
      result: {
        actionId: String(proposal._id),
        toolName: proposal.toolName,
        title: proposal.title,
        summary: proposal.summary,
        arguments: proposal.arguments,
        status: proposal.status,
      },
      sources: [],
      structuredBlock: null,
      actionProposal: {
        id: String(proposal._id),
        toolName: proposal.toolName,
        title: proposal.title,
        summary: proposal.summary,
        arguments: proposal.arguments,
        status: proposal.status,
        expiresAt: proposal.expiresAt,
      },
    };
  }

  // Read-only tool execution
  try {
    const result = await tool.execute({ args, user, requestId });
    const durationMs = Date.now() - startedAt;

    await AIToolExecution.create({
      conversationId,
      userId: user.id,
      toolName: tool.name,
      category: 'READ',
      status: 'SUCCESS',
      durationMs,
      sourceType: tool.sourceType,
    });

    const { sources, structuredBlock } = await extractAttributionAndBlock(
      tool.name,
      tool.sourceType,
      result
    );

    return {
      ok: true,
      status: 'SUCCESS',
      durationMs,
      result,
      sources,
      structuredBlock,
      actionProposal: null,
    };
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    await AIToolExecution.create({
      conversationId,
      userId: user.id,
      toolName: tool.name,
      category: 'READ',
      status: 'FAILED',
      durationMs,
      errorCode: err?.code || 'TOOL_EXECUTION_FAILED',
      sourceType: tool.sourceType,
    });
    return {
      ok: false,
      status: 'FAILED',
      durationMs,
      error: err?.message || `Tool ${tool.name} failed.`,
      sources: [],
      structuredBlock: null,
      actionProposal: null,
    };
  }
}

async function throwProposalConflict(actionId, { checkHash = false } = {}) {
  const latest = await AIActionProposal.findById(actionId);
  if (
    latest?.expiresAt &&
    latest.expiresAt.getTime() < Date.now() &&
    latest.status === AI_ACTION_STATUSES.PENDING
  ) {
    await AIActionProposal.updateOne(
      { _id: latest._id, status: AI_ACTION_STATUSES.PENDING },
      { $set: { status: AI_ACTION_STATUSES.EXPIRED } }
    );
    throw new AppError(409, 'AI_ACTION_EXPIRED', 'This action proposal has expired.');
  }
  if (
    checkHash &&
    latest &&
    computeActionPayloadHash({
      userId: latest.userId,
      toolName: latest.toolName,
      argumentsObj: latest.arguments,
    }) !== latest.payloadHash
  ) {
    throw new AppError(
      409,
      'AI_ACTION_HASH_MISMATCH',
      'Action payload integrity check failed; stale or tampered confirmation rejected.'
    );
  }
  throw new AppError(
    409,
    'AI_ACTION_ALREADY_RESOLVED',
    `Action proposal is already ${latest?.status || 'RESOLVED'}.`
  );
}

/**
 * Confirms and executes a pending AIActionProposal after verifying ownership, expiry, and payloadHash.
 */
export async function confirmActionProposal({ actionId, user, requestId }) {
  const proposal = await AIActionProposal.findById(actionId);
  if (!proposal) {
    throw new AppError(404, 'AI_ACTION_NOT_FOUND', 'Action proposal not found.');
  }
  if (String(proposal.userId) !== String(user.id)) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to confirm this action.');
  }
  if (proposal.status !== AI_ACTION_STATUSES.PENDING) {
    throw new AppError(
      409,
      'AI_ACTION_ALREADY_RESOLVED',
      `Action proposal is already ${proposal.status}.`
    );
  }
  const now = new Date();
  if (proposal.expiresAt && proposal.expiresAt.getTime() < now.getTime()) {
    await AIActionProposal.updateOne(
      { _id: proposal._id, status: AI_ACTION_STATUSES.PENDING },
      { $set: { status: AI_ACTION_STATUSES.EXPIRED } }
    );
    throw new AppError(409, 'AI_ACTION_EXPIRED', 'This action proposal has expired.');
  }

  const expectedHash = computeActionPayloadHash({
    userId: proposal.userId,
    toolName: proposal.toolName,
    argumentsObj: proposal.arguments,
  });
  if (expectedHash !== proposal.payloadHash) {
    throw new AppError(
      409,
      'AI_ACTION_HASH_MISMATCH',
      'Action payload integrity check failed; stale or tampered confirmation rejected.'
    );
  }

  const tool = getRegisteredTool(proposal.toolName);
  if (!tool) {
    throw new AppError(400, 'UNKNOWN_TOOL', 'Registered tool no longer exists.');
  }

  const parsed = tool.inputSchema.safeParse(proposal.arguments);
  if (!parsed.success) {
    throw new AppError(400, 'INVALID_TOOL_ARGUMENTS', 'Stored action arguments are invalid.');
  }

  if (typeof tool.preAuthorize === 'function') {
    await tool.preAuthorize({ args: parsed.data, user });
  }

  const claimed = await AIActionProposal.findOneAndUpdate(
    {
      _id: proposal._id,
      userId: user.id,
      status: AI_ACTION_STATUSES.PENDING,
      payloadHash: expectedHash,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    },
    {
      $set: {
        status: AI_ACTION_STATUSES.CONFIRMED,
        confirmedAt: now,
      },
    },
    { new: true }
  );

  if (!claimed) {
    await throwProposalConflict(actionId, { checkHash: true });
  }

  const startedAt = Date.now();
  try {
    const executionResult = await tool.execute({ args: parsed.data, user, requestId });
    const redactedResult = redactSensitiveData(executionResult);
    const updatedProposal = await AIActionProposal.findOneAndUpdate(
      { _id: claimed._id, status: AI_ACTION_STATUSES.CONFIRMED },
      {
        $set: {
          status: AI_ACTION_STATUSES.EXECUTED,
          executedAt: new Date(),
          executionResult: redactedResult,
          errorMessage: null,
        },
      },
      { new: true }
    );

    await AIToolExecution.create({
      conversationId: claimed.conversationId,
      userId: user.id,
      toolName: tool.name,
      category: 'WRITE',
      status: 'SUCCESS',
      durationMs: Date.now() - startedAt,
      sourceType: tool.sourceType,
    });

    await AIMessage.create({
      conversationId: claimed.conversationId,
      userId: user.id,
      role: AI_MESSAGE_ROLES.ASSISTANT,
      content: `Confirmed and executed "${claimed.title}". Changes have been saved to Wanderwise.`,
      sources: [
        {
          sourceName: 'Wanderwise Backend Action',
          sourceType: 'WANDERWISE_INTERNAL',
          sourceReference: claimed.toolName,
          retrievedAt: new Date().toISOString(),
          freshness: 'LIVE',
        },
      ],
      toolCalls: [
        {
          toolName: claimed.toolName,
          status: 'SUCCESS',
          executionTimeMs: Date.now() - startedAt,
          summary: claimed.title,
        },
      ],
    });

    await AIConversation.updateOne(
      { _id: claimed.conversationId },
      { $set: { lastMessageAt: new Date() } }
    );

    return {
      action: serializeActionProposal(updatedProposal || claimed),
      executionResult: (updatedProposal || claimed).executionResult,
    };
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const safeErrorMsg = String(err?.message || 'Execution failed.').slice(0, 500);
    await AIActionProposal.updateOne(
      { _id: claimed._id, status: AI_ACTION_STATUSES.CONFIRMED },
      {
        $set: {
          status: AI_ACTION_STATUSES.FAILED,
          errorMessage: safeErrorMsg,
        },
      }
    );
    await AIToolExecution.create({
      conversationId: claimed.conversationId,
      userId: user.id,
      toolName: tool.name,
      category: 'WRITE',
      status: 'FAILED',
      durationMs,
      errorCode: err?.code || 'TOOL_EXECUTION_FAILED',
      sourceType: tool.sourceType,
    });
    throw err;
  }
}

export async function rejectActionProposal({ actionId, user }) {
  const proposal = await AIActionProposal.findById(actionId);
  if (!proposal) {
    throw new AppError(404, 'AI_ACTION_NOT_FOUND', 'Action proposal not found.');
  }
  if (String(proposal.userId) !== String(user.id)) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to reject this action.');
  }
  if (proposal.status !== AI_ACTION_STATUSES.PENDING) {
    throw new AppError(
      409,
      'AI_ACTION_ALREADY_RESOLVED',
      `Action proposal is already ${proposal.status}.`
    );
  }

  const now = new Date();
  if (proposal.expiresAt && proposal.expiresAt.getTime() < now.getTime()) {
    await AIActionProposal.updateOne(
      { _id: proposal._id, status: AI_ACTION_STATUSES.PENDING },
      { $set: { status: AI_ACTION_STATUSES.EXPIRED } }
    );
    throw new AppError(409, 'AI_ACTION_EXPIRED', 'This action proposal has expired.');
  }

  const rejected = await AIActionProposal.findOneAndUpdate(
    {
      _id: proposal._id,
      userId: user.id,
      status: AI_ACTION_STATUSES.PENDING,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    },
    {
      $set: {
        status: AI_ACTION_STATUSES.REJECTED,
        rejectedAt: now,
      },
    },
    { new: true }
  );

  if (!rejected) {
    await throwProposalConflict(actionId);
  }

  await AIMessage.create({
    conversationId: rejected.conversationId,
    userId: user.id,
    role: AI_MESSAGE_ROLES.ASSISTANT,
    content: `Action "${rejected.title}" was rejected. No changes were made.`,
  });

  return { action: serializeActionProposal(rejected) };
}

export function serializeActionProposal(p) {
  return {
    id: String(p._id),
    conversationId: String(p.conversationId),
    toolName: p.toolName,
    title: p.title,
    summary: p.summary,
    arguments: p.arguments,
    status: p.status,
    expiresAt: p.expiresAt,
    confirmedAt: p.confirmedAt,
    rejectedAt: p.rejectedAt,
    executedAt: p.executedAt,
    errorMessage: p.errorMessage,
  };
}

async function resolveDestinationImageMap(destinationIds = []) {
  const validIds = destinationIds.filter((id) => /^[0-9a-fA-F]{24}$/.test(String(id)));
  if (validIds.length === 0) return new Map();
  const docs = await Destination.find({
    _id: { $in: validIds },
    status: DESTINATION_STATUSES.PUBLISHED,
  })
    .select('_id coverImage')
    .lean();
  const map = new Map();
  for (const d of docs) {
    const clean = sanitizePublicCoverImage(d.coverImage);
    if (clean) map.set(String(d._id), clean);
  }
  return map;
}

async function resolveAttractionImageMap(attractionIds = []) {
  const validIds = attractionIds.filter((id) => /^[0-9a-fA-F]{24}$/.test(String(id)));
  if (validIds.length === 0) return new Map();
  const docs = await Attraction.find({
    _id: { $in: validIds },
    publicationStatus: KNOWLEDGE_PUBLICATION_STATUSES.PUBLISHED,
  })
    .select('_id imageAssets')
    .lean();
  const map = new Map();
  for (const a of docs) {
    const clean = filterPublicMediaItems(a.imageAssets);
    if (clean.length > 0) map.set(String(a._id), clean[0]);
  }
  return map;
}

async function extractAttributionAndBlock(toolName, defaultSourceType, result) {
  const now = new Date().toISOString();
  const sources = [];
  let structuredBlock = null;

  if (toolName === 'recommendDestinations' || toolName === 'findSimilarDestinations') {
    sources.push({
      sourceName:
        result?.providerSource === 'python_intelligence'
          ? 'Wanderwise Python Recommendation Engine'
          : 'Wanderwise Recommendation Engine',
      sourceType: 'ALGORITHMIC_ESTIMATE',
      sourceReference: result?.algorithm || toolName,
      retrievedAt: result?.generatedAt || now,
      freshness: 'LIVE',
    });
    if (Array.isArray(result?.items) && result.items.length > 0) {
      const top = result.items.slice(0, 5);
      const imageMap = await resolveDestinationImageMap(top.map((i) => i.destination?.id));
      structuredBlock = {
        type: 'recommendations',
        title: toolName === 'findSimilarDestinations' ? 'Similar Destinations' : 'Recommended Destinations',
        items: top.map((item) => ({
          id: item.destination?.id,
          name: item.destination?.name,
          slug: item.destination?.slug,
          country: item.destination?.country,
          stateProvince: item.destination?.stateProvince || '',
          budgetLevel: item.destination?.budgetLevel || '',
          activityTags: item.destination?.activityTags || [],
          attractionCount: item.destination?.attractionCount || 0,
          indicativeBudget: item.destination?.indicativeBudget || null,
          score: item.score ?? item.similarityScore,
          reasons: item.reasons || [],
          verificationStatus: item.destination?.provenance?.classification || '',
          coverImage: imageMap.get(String(item.destination?.id)) || null,
        })),
      };
    }
  } else if (toolName === 'searchDestinations' || toolName === 'getDestinationDetails') {
    const destList =
      toolName === 'getDestinationDetails'
        ? result?.destination
          ? [result.destination]
          : []
        : Array.isArray(result?.items)
          ? result.items.slice(0, 4)
          : [];
    const primaryProvenance =
      destList[0]?.provenance?.classification || result?.provenance?.classification || 'ADMIN_ENTERED';
    sources.push({
      sourceName:
        toolName === 'getDestinationDetails' && destList[0]?.name
          ? `Wanderwise Destination Knowledge: ${destList[0].name}`
          : 'Wanderwise Curated Destination Directory',
      sourceType: 'WANDERWISE_INTERNAL',
      sourceReference: destList[0]?.slug || toolName,
      retrievedAt: result?.retrievedAt || now,
      freshness: 'LIVE',
      verificationStatus: primaryProvenance,
    });
    if (destList.length > 0) {
      const imageMap = await resolveDestinationImageMap(destList.map((d) => String(d.id || d._id)));
      structuredBlock = {
        type: 'destinationCards',
        title: toolName === 'getDestinationDetails' ? destList[0].name : 'Destinations Found',
        items: destList.map((d) => {
          const did = String(d.id || d._id);
          return {
            id: did,
            name: d.name,
            slug: d.slug,
            country: d.country,
            stateProvince: d.stateProvince || '',
            shortDescription: d.shortDescription || '',
            budgetLevel: d.budgetLevel || '',
            activityTags: d.activityTags || [],
            indicativeBudget: d.indicativeBudget || null,
            typicalDurationDays: d.typicalDurationDays || null,
            verificationStatus: d.provenance?.classification || 'ADMIN_ENTERED',
            coverImage: imageMap.get(did) || sanitizePublicCoverImage(d.coverImage) || null,
          };
        }),
      };
    }
  } else if (toolName === 'getDestinationAttractions' || toolName === 'listDestinationAttractions') {
    const attrList = Array.isArray(result?.items) ? result.items.slice(0, 6) : [];
    const hasVerified = attrList.some(
      (a) => a.sourceMetadata?.verificationStatus === 'VERIFIED'
    );
    sources.push({
      sourceName: result?.destination?.name
        ? `Wanderwise Attractions: ${result.destination.name}`
        : 'Wanderwise Curated Attractions Knowledge Base',
      sourceType: 'WANDERWISE_INTERNAL',
      sourceReference: result?.destination?.slug || toolName,
      retrievedAt: now,
      freshness: 'LIVE',
      verificationStatus: attrList.length > 0 ? (hasVerified ? 'VERIFIED' : 'UNVERIFIED') : '',
    });
    if (attrList.length > 0) {
      const attrImages = await resolveAttractionImageMap(attrList.map((a) => a._id || a.id));
      structuredBlock = {
        type: 'attractionCards',
        title: result?.destination?.name
          ? `Curated Attractions — ${result.destination.name}`
          : 'Curated Attractions',
        items: attrList.map((a) => ({
          id: String(a._id || a.id),
          name: a.name,
          slug: a.slug,
          category: a.category,
          activityTags: a.activityTags || [],
          recommendedVisitDuration: a.recommendedVisitDuration || '',
          shortDescription: a.shortDescription || '',
          verificationStatus: a.sourceMetadata?.verificationStatus || 'UNVERIFIED',
          image: attrImages.get(String(a._id || a.id)) || null,
        })),
      };
    }
  } else if (toolName === 'listDestinationActivities') {
    const actList = Array.isArray(result?.items) ? result.items.slice(0, 8) : [];
    sources.push({
      sourceName: result?.destination?.name
        ? `Wanderwise Activities: ${result.destination.name}`
        : 'Wanderwise Activity Taxonomy',
      sourceType: 'WANDERWISE_INTERNAL',
      sourceReference: result?.destination?.slug || 'listDestinationActivities',
      retrievedAt: now,
      freshness: 'LIVE',
      verificationStatus: 'VERIFIED',
    });
    if (actList.length > 0) {
      structuredBlock = {
        type: 'activityCards',
        title: result?.destination?.name
          ? `Curated Activities — ${result.destination.name}`
          : 'Curated Travel Activities',
        items: actList.map((act) => ({
          id: String(act._id || act.id || act.key),
          key: act.key,
          name: act.name,
          category: act.category,
          description: act.description || '',
        })),
      };
    }
  } else if (toolName === 'listDestinationGuides') {
    const guideList = Array.isArray(result?.items) ? result.items.slice(0, 4) : [];
    for (const g of guideList.slice(0, 3)) {
      sources.push({
        sourceName: `Wanderwise Travel Guide: ${g.title}`,
        sourceType: 'WANDERWISE_INTERNAL',
        sourceReference: g.slug || String(g._id || g.id),
        retrievedAt: now,
        freshness: 'LIVE',
        verificationStatus: g.sourceMetadata?.verificationStatus || 'UNVERIFIED',
        lastVerifiedAt: g.lastVerifiedAt ? new Date(g.lastVerifiedAt).toISOString() : '',
      });
    }
    if (sources.length === 0) {
      sources.push({
        sourceName: 'Wanderwise Travel Guides',
        sourceType: 'WANDERWISE_INTERNAL',
        sourceReference: result?.destination?.slug || 'listDestinationGuides',
        retrievedAt: now,
        freshness: 'LIVE',
      });
    }
    if (guideList.length > 0) {
      structuredBlock = {
        type: 'guideCards',
        title: result?.destination?.name
          ? `Travel Guides — ${result.destination.name}`
          : 'Published Travel Guides',
        items: guideList.map((g) => ({
          id: String(g._id || g.id || g.slug),
          title: g.title,
          slug: g.slug,
          category: g.category,
          content: g.content,
          preparationTips: g.preparationTips || [],
          localTravelInformation: g.localTravelInformation || '',
          safetyInformation: g.safetyInformation || '',
          seasonalInformation: g.seasonalInformation || '',
          verificationStatus: g.sourceMetadata?.verificationStatus || 'UNVERIFIED',
        })),
      };
    }
  } else if (toolName === 'listDestinationBudgets') {
    const budgetList = Array.isArray(result?.items) ? result.items.slice(0, 4) : [];
    const destInfo = result?.destination || {};
    sources.push({
      sourceName: destInfo.name
        ? `Wanderwise Planning Budget Estimate: ${destInfo.name}`
        : 'Wanderwise Destination Budget Estimates',
      sourceType: 'WANDERWISE_INTERNAL',
      sourceReference: destInfo.slug || 'listDestinationBudgets',
      retrievedAt: now,
      freshness: 'ESTIMATED',
      verificationStatus: budgetList[0]?.sourceMetadata?.verificationStatus || 'ESTIMATED',
      isEstimate: true,
    });
    if (budgetList.length > 0 || destInfo.indicativeBudget?.maxPerDay != null) {
      structuredBlock = {
        type: 'destinationBudgetCards',
        title: destInfo.name
          ? `Indicative Daily Budget — ${destInfo.name}`
          : 'Indicative Destination Budget',
        destinationName: destInfo.name || '',
        destinationSlug: destInfo.slug || '',
        indicativeBudget: destInfo.indicativeBudget || null,
        indicativeBudgetNormalized: destInfo.indicativeBudgetNormalized || null,
        isEstimate: true,
        items: budgetList.map((b) => ({
          id: String(b._id || b.id),
          currency: b.currency,
          budgetLevel: b.budgetLevel,
          travelerType: b.travelerType,
          dailyTotalEstimate: b.dailyTotalEstimate,
          accommodationEstimate: b.accommodationEstimate,
          foodEstimate: b.foodEstimate,
          localTransportEstimate: b.localTransportEstimate,
          activitiesEstimate: b.activitiesEstimate,
          minimumTripDuration: b.minimumTripDuration,
          maximumTripDuration: b.maximumTripDuration,
          estimationMethod: b.estimationMethod,
          isEstimate: true,
          normalizedEstimate: b.normalizedEstimate || null,
          verificationStatus: b.sourceMetadata?.verificationStatus || 'UNVERIFIED',
        })),
      };
    }
  } else if (toolName === 'listDestinationSampleItineraries') {
    const itinList = Array.isArray(result?.items) ? result.items.slice(0, 3) : [];
    const destInfo = result?.destination || {};
    for (const it of itinList) {
      sources.push({
        sourceName: `Wanderwise Sample Itinerary: ${it.title}`,
        sourceType: 'WANDERWISE_INTERNAL',
        sourceReference: it.slug || String(it._id || it.id),
        retrievedAt: now,
        freshness: 'STATIC',
        verificationStatus: it.sourceMetadata?.verificationStatus || 'UNVERIFIED',
      });
    }
    if (sources.length === 0) {
      sources.push({
        sourceName: 'Wanderwise Sample Itineraries',
        sourceType: 'WANDERWISE_INTERNAL',
        sourceReference: destInfo.slug || 'listDestinationSampleItineraries',
        retrievedAt: now,
        freshness: 'LIVE',
      });
    }
    if (itinList.length > 0) {
      structuredBlock = {
        type: 'sampleItineraryCards',
        title: destInfo.name
          ? `Sample Itineraries — ${destInfo.name}`
          : 'Sample Itineraries',
        destinationName: destInfo.name || '',
        destinationSlug: destInfo.slug || '',
        items: itinList.map((it) => ({
          id: String(it._id || it.id || it.slug),
          title: it.title,
          slug: it.slug,
          durationDays: it.durationDays,
          durationNights: it.durationNights,
          travelStyle: it.travelStyle,
          budgetLevel: it.budgetLevel,
          activityTags: it.activityTags || [],
          description: it.description,
          days: (it.days || []).map((d) => ({
            dayNumber: d.dayNumber,
            title: d.title,
            description: d.description,
            activities: d.activities || [],
            suggestedDuration: d.suggestedDuration || '',
            travelNotes: d.travelNotes || '',
          })),
          verificationStatus: it.sourceMetadata?.verificationStatus || 'UNVERIFIED',
        })),
      };
    }
  } else if (toolName === 'optimizeItinerary') {
    sources.push({
      sourceName: 'Wanderwise Itinerary Optimizer',
      sourceType: 'ALGORITHMIC_ESTIMATE',
      sourceReference: result?.algorithm || 'optimizeItinerary',
      retrievedAt: now,
      freshness: 'LIVE',
    });
    const activities = result?.proposedActivities || result?.optimizedActivities || [];
    if (Array.isArray(activities) && activities.length > 0) {
      structuredBlock = {
        type: 'itineraryPreview',
        title: 'Proposed Itinerary Optimization',
        tripId: result.tripId,
        dayId: result.dayId,
        activities,
      };
    }
  } else if (toolName === 'calculateRoute' || toolName === 'optimizeMultiStopRoute') {
    sources.push({
      sourceName:
        result?.provider === 'osrm'
          ? 'OSRM Routing Service'
          : 'Wanderwise Mock Routing Adapter',
      sourceType: result?.provider === 'osrm' ? 'EXTERNAL_API' : 'ALGORITHMIC_ESTIMATE',
      sourceReference: toolName,
      retrievedAt: result?.retrievedAt || now,
      freshness: result?.freshness || 'ESTIMATED',
    });
    structuredBlock = {
      type: 'routePreview',
      title: 'Route Summary',
      distanceKm: result?.optimizedDistanceKm ?? result?.distanceKm ?? null,
      durationMinutes: result?.durationMinutes ?? null,
      provider: result?.provider || 'mock_routing_adapter',
      isStraightLineApproximation: Boolean(result?.isStraightLineApproximation),
    };
  } else if (toolName === 'analyzeTripSpending' || toolName === 'getTripBudget') {
    sources.push({
      sourceName: 'Wanderwise Financial Engine',
      sourceType: 'WANDERWISE_INTERNAL',
      sourceReference: toolName,
      retrievedAt: now,
      freshness: 'LIVE',
    });
    structuredBlock = {
      type: 'budgetSummary',
      title: 'Trip Budget & Spending Summary',
      budget: result?.budget || result,
      balances: result?.balances || [],
    };
  } else if (toolName === 'getWeatherForecast') {
    sources.push({
      sourceName: result?.provider === 'open-meteo' ? 'Open-Meteo' : 'Weather Adapter',
      sourceType: 'EXTERNAL_API',
      sourceReference: result?.locationName || 'Weather forecast',
      retrievedAt: result?.retrievedAt || now,
      freshness: result?.freshness || 'UNAVAILABLE',
    });
    if (result?.available) {
      structuredBlock = {
        type: 'weatherSummary',
        title: `Weather Forecast${result.locationName ? ` — ${result.locationName}` : ''}`,
        provider: result.provider,
        freshness: result.freshness,
        current: result.current,
        daily: result.daily || [],
      };
    }
  } else if (toolName === 'searchTravelInformation') {
    const chunks = result?.chunks || [];
    for (const c of chunks.slice(0, 3)) {
      sources.push({
        sourceName: c.source || 'Wanderwise Knowledge Base',
        sourceType: 'RAG_KNOWLEDGE',
        sourceReference: `${c.documentId}#${c.chunkIndex}`,
        retrievedAt: result?.retrievedAt || now,
        freshness: c.isEstimate ? 'ESTIMATED' : result?.freshness || 'LIVE',
        verificationStatus: c.verificationStatus || '',
        isEstimate: Boolean(c.isEstimate),
      });
    }
  } else {
    sources.push({
      sourceName: 'Wanderwise',
      sourceType: defaultSourceType || 'WANDERWISE_INTERNAL',
      sourceReference: toolName,
      retrievedAt: now,
      freshness: 'LIVE',
    });
  }

  return { sources, structuredBlock };
}
