import { AuditLog } from './auditLog.model.js';

const SENSITIVE_KEY_PATTERN =
  /password|token|secret|otp|code|cookie|authorization|apikey|hash/i;

function sanitizeMetadata(input, depth = 0) {
  if (input === null || input === undefined) return undefined;
  if (depth > 3) return '[TRUNCATED]';
  if (typeof input !== 'object') return input;
  if (Array.isArray(input)) {
    return input.slice(0, 20).map((item) => sanitizeMetadata(item, depth + 1));
  }

  const output = {};
  for (const [key, value] of Object.entries(input)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      continue;
    }
    if (value !== undefined) {
      output[key] = sanitizeMetadata(value, depth + 1);
    }
  }
  return output;
}

/**
 * Records an immutable server-side audit log entry with sanitized metadata.
 */
export async function recordAuditLog({
  actorId,
  actorRole,
  action,
  entityType,
  entityId,
  changedFields = [],
  metadata = {},
  requestId = null,
}) {
  return AuditLog.create({
    actorId,
    actorRole,
    action,
    entityType,
    entityId: String(entityId),
    changedFields: Array.from(new Set(changedFields)).slice(0, 50),
    metadata: sanitizeMetadata(metadata) || {},
    requestId: requestId || null,
  });
}

export async function queryAuditLogs({
  page = 1,
  limit = 20,
  action,
  entityType,
  actorId,
  entityId,
  from,
  to,
}) {
  const filter = {};
  if (action) filter.action = action;
  if (entityType) filter.entityType = entityType;
  if (actorId) filter.actorId = actorId;
  if (entityId) filter.entityId = String(entityId);

  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = new Date(from);
    if (to) filter.createdAt.$lte = new Date(to);
  }

  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('actorId', 'name email role')
      .lean(),
    AuditLog.countDocuments(filter),
  ]);

  return {
    items: items.map((entry) => ({
      id: String(entry._id),
      actor: entry.actorId
        ? {
            id: String(entry.actorId._id),
            name: entry.actorId.name,
            email: entry.actorId.email,
            role: entry.actorId.role,
          }
        : { id: String(entry.actorId), role: entry.actorRole },
      actorRole: entry.actorRole,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      changedFields: entry.changedFields || [],
      metadata: entry.metadata || {},
      requestId: entry.requestId,
      createdAt: entry.createdAt,
    })),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}
