import { runCopilotTurn } from './ai.orchestrator.js';

function sendSuccess(res, { statusCode = 200, message, data }) {
  return res.status(statusCode).json({
    success: true,
    ...(message ? { message } : {}),
    data,
  });
}
import {
  createConversation,
  deleteConversation,
  getAiCapabilities,
  getAiHealth,
  getConversationDetail,
  listConversations,
  updateConversation,
} from './ai.service.js';
import { confirmActionProposal, rejectActionProposal } from './ai.tool.executor.js';
import {
  createConversationSchema,
  listConversationsQuerySchema,
  sendMessageSchema,
  updateConversationSchema,
} from './ai.validation.js';

export function healthController(_req, res) {
  const data = getAiHealth();
  return sendSuccess(res, { message: 'AI Copilot health retrieved.', data });
}

export function capabilitiesController(_req, res) {
  const data = getAiCapabilities();
  return sendSuccess(res, { message: 'AI Copilot capabilities retrieved.', data });
}

export async function createConversationController(req, res) {
  const payload = createConversationSchema.parse(req.body || {});
  const data = await createConversation({
    userId: req.user.id,
    title: payload.title,
    tripId: payload.tripId || null,
  });
  return sendSuccess(res, { statusCode: 201, message: 'Conversation created.', data });
}

export async function listConversationsController(req, res) {
  const query = listConversationsQuerySchema.parse(req.query);
  const data = await listConversations({ userId: req.user.id, ...query });
  return sendSuccess(res, { message: 'Conversations retrieved.', data });
}

export async function getConversationController(req, res) {
  const data = await getConversationDetail({
    conversationId: req.params.conversationId,
    userId: req.user.id,
  });
  return sendSuccess(res, { message: 'Conversation retrieved.', data });
}

export async function updateConversationController(req, res) {
  const payload = updateConversationSchema.parse(req.body || {});
  const data = await updateConversation({
    conversationId: req.params.conversationId,
    userId: req.user.id,
    payload,
  });
  return sendSuccess(res, { message: 'Conversation updated.', data });
}

export async function deleteConversationController(req, res) {
  const data = await deleteConversation({
    conversationId: req.params.conversationId,
    userId: req.user.id,
  });
  return sendSuccess(res, { message: 'Conversation deleted.', data });
}

export async function sendMessageController(req, res) {
  const payload = sendMessageSchema.parse(req.body || {});
  const wantsStream =
    req.query.stream === 'true' ||
    String(req.headers.accept || '').includes('text/event-stream');

  if (!wantsStream) {
    const data = await runCopilotTurn({
      conversationId: req.params.conversationId,
      user: req.user,
      messageContent: payload.content,
      tripId: payload.tripId || null,
      requestId: req.requestId,
      stream: false,
    });
    return sendSuccess(res, { statusCode: 201, message: 'Copilot response generated.', data });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let closed = false;
  req.on('close', () => {
    closed = true;
  });

  const writeEvent = (event, data) => {
    if (closed) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    await runCopilotTurn({
      conversationId: req.params.conversationId,
      user: req.user,
      messageContent: payload.content,
      tripId: payload.tripId || null,
      requestId: req.requestId,
      stream: true,
      onEvent: ({ type, data }) => writeEvent(type, data),
    });
  } catch (err) {
    writeEvent('error', {
      code: err?.code || 'AI_TURN_FAILED',
      message: err?.message || 'Failed to generate AI response.',
    });
  } finally {
    if (!closed) res.end();
  }
  return undefined;
}

export async function confirmActionController(req, res) {
  const data = await confirmActionProposal({
    actionId: req.params.actionId,
    user: req.user,
    requestId: req.requestId,
  });
  return sendSuccess(res, { message: 'Action confirmed and executed.', data });
}

export async function rejectActionController(req, res) {
  const data = await rejectActionProposal({
    actionId: req.params.actionId,
    user: req.user,
  });
  return sendSuccess(res, { message: 'Action proposal rejected.', data });
}
