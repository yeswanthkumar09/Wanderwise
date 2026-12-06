import { AppError } from '../../utils/AppError.js';
import { AIActionProposal } from './ai.actionProposal.model.js';
import { AIConversation, AI_CONVERSATION_STATUSES } from './ai.conversation.model.js';
import { AIMessage } from './ai.message.model.js';
import { serializeMessage } from './ai.orchestrator.js';
import { getAiProviderStatus } from './ai.provider.js';
import { serializeActionProposal } from './ai.tool.executor.js';
import { listRegisteredTools } from './ai.tool.registry.js';

export async function createConversation({ userId, title, tripId = null }) {
  const conv = await AIConversation.create({
    userId,
    title: title || 'New Travel Conversation',
    contextMetadata: {
      activeTripId: tripId || null,
    },
    lastMessageAt: new Date(),
  });
  return serializeConversation(conv);
}

export async function listConversations({ userId, status = 'ACTIVE', page = 1, limit = 20 }) {
  const skip = (page - 1) * limit;
  const filter = { userId };
  if (status) filter.status = status;

  const [items, total] = await Promise.all([
    AIConversation.find(filter).sort({ lastMessageAt: -1 }).skip(skip).limit(limit).lean(),
    AIConversation.countDocuments(filter),
  ]);

  return {
    items: items.map(serializeConversation),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function getConversationDetail({ conversationId, userId }) {
  const conv = await AIConversation.findById(conversationId).lean();
  if (!conv) {
    throw new AppError(404, 'AI_CONVERSATION_NOT_FOUND', 'Conversation not found.');
  }
  if (String(conv.userId) !== String(userId)) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this conversation.');
  }

  const [messages, proposals] = await Promise.all([
    AIMessage.find({ conversationId: conv._id }).sort({ createdAt: 1 }).limit(100).lean(),
    AIActionProposal.find({ conversationId: conv._id, userId }).sort({ createdAt: -1 }).lean(),
  ]);

  const proposalMap = new Map(proposals.map((p) => [String(p._id), serializeActionProposal(p)]));

  return {
    conversation: serializeConversation(conv),
    messages: messages.map((m) =>
      serializeMessage(
        m,
        (m.pendingActions || []).map((id) => proposalMap.get(String(id))).filter(Boolean)
      )
    ),
    actions: proposals.map(serializeActionProposal),
  };
}

export async function updateConversation({ conversationId, userId, payload }) {
  const conv = await AIConversation.findById(conversationId);
  if (!conv) {
    throw new AppError(404, 'AI_CONVERSATION_NOT_FOUND', 'Conversation not found.');
  }
  if (String(conv.userId) !== String(userId)) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this conversation.');
  }

  if (payload.title !== undefined) conv.title = payload.title;
  if (payload.status !== undefined) conv.status = payload.status;
  await conv.save();
  return serializeConversation(conv);
}

export async function deleteConversation({ conversationId, userId }) {
  const conv = await AIConversation.findById(conversationId);
  if (!conv) {
    throw new AppError(404, 'AI_CONVERSATION_NOT_FOUND', 'Conversation not found.');
  }
  if (String(conv.userId) !== String(userId)) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this conversation.');
  }

  await Promise.all([
    AIMessage.deleteMany({ conversationId: conv._id }),
    AIActionProposal.deleteMany({ conversationId: conv._id }),
    AIConversation.deleteOne({ _id: conv._id }),
  ]);

  return { deleted: true, conversationId: String(conv._id) };
}

export function getAiHealth() {
  const status = getAiProviderStatus();
  return {
    ...status,
    timestamp: new Date().toISOString(),
  };
}

export function getAiCapabilities() {
  const status = getAiProviderStatus();
  const tools = listRegisteredTools();
  return {
    provider: status,
    tools: tools.map((t) => ({
      name: t.name,
      description: t.description,
      category: t.category,
      requiresConfirmation: t.requiresConfirmation,
      sourceType: t.sourceType,
    })),
    ragEnabled: true,
    confirmationRequiredForWrites: true,
  };
}

function serializeConversation(conv) {
  return {
    id: String(conv._id),
    title: conv.title,
    status: conv.status || AI_CONVERSATION_STATUSES.ACTIVE,
    contextMetadata: conv.contextMetadata || {},
    tokenUsage: conv.tokenUsage || { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
    lastMessageAt: conv.lastMessageAt,
    createdAt: conv.createdAt,
    updatedAt: conv.updatedAt,
  };
}
