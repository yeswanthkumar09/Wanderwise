import { AppError } from '../../utils/AppError.js';
import {
  buildAuthorizedPrivateDocAccess,
  deletePrivateMediaAsset,
  uploadPrivateExpenseReceipt,
} from '../../services/media.service.js';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../audit/auditLog.model.js';
import { recordAuditLog } from '../audit/audit.service.js';
import { NOTIFICATION_TYPES } from '../notifications/notification.model.js';
import { createNotification } from '../notifications/notification.service.js';
import { ItineraryActivity } from '../trips/itineraryActivity.model.js';
import { loadTripWithAccess, withOptionalTransaction } from '../trips/trip.helpers.js';
import { TRIP_MEMBER_ROLES } from '../trips/trip.model.js';
import { User } from '../users/user.model.js';
import { evaluateBudgetIntelligence } from './budgetIntelligence.service.js';
import {
  calculateExpenseShares,
  computeBalancesAndSettlements,
  fromMinorUnits,
  toMinorUnits,
} from './expense.math.js';
import { EXPENSE_CATEGORIES, Expense } from './expense.model.js';
import { Settlement } from './settlement.model.js';
import { TripBudget } from './tripBudget.model.js';

function isMemberOfTrip(trip, userId) {
  return (trip.members || []).some((m) => String(m.userId) === String(userId));
}

async function buildExpenseUserMap(trip, expenses = [], settlements = []) {
  const ids = new Set();
  for (const m of trip.members || []) ids.add(String(m.userId));
  for (const e of expenses) {
    ids.add(String(e.createdBy));
    ids.add(String(e.paidBy));
    if (e.voidedBy) ids.add(String(e.voidedBy));
    for (const p of e.participants || []) ids.add(String(p.userId));
  }
  for (const s of settlements) {
    ids.add(String(s.fromUserId));
    ids.add(String(s.toUserId));
    ids.add(String(s.recordedBy));
    if (s.voidedBy) ids.add(String(s.voidedBy));
  }

  if (ids.size === 0) return new Map();
  const users = await User.find({ _id: { $in: Array.from(ids) } })
    .select('name email')
    .lean();
  return new Map(users.map((u) => [String(u._id), u]));
}

function serializeExpense(exp, userMap = new Map()) {
  const doc = exp.toObject ? exp.toObject() : exp;
  const currency = doc.currency || 'USD';
  const payer = userMap.get(String(doc.paidBy));
  const creator = userMap.get(String(doc.createdBy));

  return {
    id: String(doc._id),
    tripId: String(doc.tripId),
    title: doc.title,
    description: doc.description || '',
    category: doc.category,
    amountMinor: doc.amountMinor,
    amount: fromMinorUnits(doc.amountMinor, currency),
    currency,
    expenseDate: doc.expenseDate,
    paymentMethod: doc.paymentMethod,
    splitType: doc.splitType,
    paidBy: String(doc.paidBy),
    paidByName: payer?.name || 'Member',
    createdBy: String(doc.createdBy),
    createdByName: creator?.name || 'Member',
    participants: (doc.participants || []).map((p) => {
      const u = userMap.get(String(p.userId));
      return {
        userId: String(p.userId),
        name: u?.name || 'Member',
        shareMinor: p.shareMinor,
        share: fromMinorUnits(p.shareMinor, currency),
        percentage: p.percentageBps !== null && p.percentageBps !== undefined ? p.percentageBps / 100 : null,
      };
    }),
    receipt: doc.receipt?.publicId
      ? {
          publicId: doc.receipt.publicId,
          originalFilename: doc.receipt.originalFilename,
          mimeType: doc.receipt.mimeType,
          bytes: doc.receipt.bytes,
        }
      : null,
    notes: doc.notes || '',
    status: doc.status,
    voidedAt: doc.voidedAt || null,
    voidedBy: doc.voidedBy ? String(doc.voidedBy) : null,
    version: doc.__v ?? 0,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function serializeSettlement(stl, userMap = new Map()) {
  const doc = stl.toObject ? stl.toObject() : stl;
  const currency = doc.currency || 'USD';
  const fromUser = userMap.get(String(doc.fromUserId));
  const toUser = userMap.get(String(doc.toUserId));
  const recorder = userMap.get(String(doc.recordedBy));

  return {
    id: String(doc._id),
    tripId: String(doc.tripId),
    fromUserId: String(doc.fromUserId),
    fromUserName: fromUser?.name || 'Member',
    toUserId: String(doc.toUserId),
    toUserName: toUser?.name || 'Member',
    amountMinor: doc.amountMinor,
    amount: fromMinorUnits(doc.amountMinor, currency),
    currency,
    settlementDate: doc.settlementDate,
    paymentMethod: doc.paymentMethod,
    reference: doc.reference || '',
    notes: doc.notes || '',
    recordedBy: String(doc.recordedBy),
    recordedByName: recorder?.name || 'Member',
    status: doc.status,
    voidedAt: doc.voidedAt || null,
    voidedBy: doc.voidedBy ? String(doc.voidedBy) : null,
    disclaimer:
      'Manually recorded payment confirmation. Wanderwise does not verify or process external bank/UPI transfers.',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function canModifyExpense(trip, memberRole, expense, userId) {
  if (memberRole === TRIP_MEMBER_ROLES.OWNER) return true;
  if (memberRole === TRIP_MEMBER_ROLES.VIEWER) return false;
  return (
    String(expense.createdBy) === String(userId) || String(expense.paidBy) === String(userId)
  );
}

async function notifyTripMembersFinancial({
  trip,
  actorId,
  recipientIds,
  type,
  title,
  message,
  dedupePrefix,
}) {
  const targets = Array.from(new Set(recipientIds.map(String))).filter(
    (uid) => uid !== String(actorId) && isMemberOfTrip(trip, uid)
  );
  await Promise.all(
    targets.map((uid) =>
      createNotification({
        userId: uid,
        type,
        title,
        message,
        entityType: 'Trip',
        entityId: String(trip._id),
        linkRoute: `/customer/trips/${trip._id}/expenses`,
        dedupeKey: dedupePrefix ? `${dedupePrefix}:${uid}` : undefined,
        sendEmail: false,
      })
    )
  );
}

async function checkAndNotifyBudgetThresholds({ trip, budgetDoc, activeExpenses }) {
  if (!budgetDoc || budgetDoc.totalBudgetMinor <= 0) return;
  const spentMinor = activeExpenses
    .filter((e) => e.currency === budgetDoc.currency)
    .reduce((s, e) => s + Number(e.amountMinor || 0), 0);

  const pct = (spentMinor / budgetDoc.totalBudgetMinor) * 100;
  const threshold = pct >= 100 ? 100 : pct >= 80 ? 80 : 0;
  if (threshold === 0) return;

  await notifyTripMembersFinancial({
    trip,
    actorId: null,
    recipientIds: (trip.members || []).map((m) => m.userId),
    type: NOTIFICATION_TYPES.BUDGET_THRESHOLD_CROSSED,
    title:
      threshold >= 100
        ? `Budget exceeded on ${trip.title}`
        : `80% of budget used on ${trip.title}`,
    message:
      threshold >= 100
        ? `Actual ${budgetDoc.currency} spending has exceeded your configured trip budget.`
        : `Your trip has reached ${Math.round(pct)}% of its ${budgetDoc.currency} budget.`,
    dedupePrefix: `budget-threshold:${trip._id}:${budgetDoc.currency}:${threshold}`,
  });
}

export async function createExpense({ tripId, userId, userRole, payload, requestId }) {
  const { trip } = await loadTripWithAccess(tripId, userId, [
    TRIP_MEMBER_ROLES.OWNER,
    TRIP_MEMBER_ROLES.EDITOR,
  ]);

  if (!isMemberOfTrip(trip, payload.paidBy)) {
    throw new AppError(400, 'INVALID_PAYER', 'The payer must be an active member of this trip.');
  }

  for (const p of payload.participants) {
    if (!isMemberOfTrip(trip, p.userId)) {
      throw new AppError(
        400,
        'INVALID_PARTICIPANT',
        'All expense participants must be active members of this trip.'
      );
    }
  }

  const currency = payload.currency.toUpperCase();
  const amountMinor = toMinorUnits(payload.amount, currency);
  const participants = calculateExpenseShares({
    amountMinor,
    currency,
    splitType: payload.splitType,
    participants: payload.participants,
  });

  const expense = await Expense.create({
    tripId: trip._id,
    createdBy: userId,
    paidBy: payload.paidBy,
    title: payload.title,
    description: payload.description || '',
    category: payload.category || 'OTHER',
    amountMinor,
    currency,
    expenseDate: payload.expenseDate || new Date(),
    paymentMethod: payload.paymentMethod || 'CARD',
    splitType: payload.splitType,
    participants,
    notes: payload.notes || '',
    status: 'ACTIVE',
  });

  await recordAuditLog({
    actorId: userId,
    actorRole: userRole,
    action: AUDIT_ACTIONS.EXPENSE_CREATED,
    entityType: AUDIT_ENTITY_TYPES.EXPENSE,
    entityId: String(expense._id),
    changedFields: ['title', 'amountMinor', 'currency', 'category', 'splitType'],
    metadata: { tripId: String(trip._id), currency, category: expense.category },
    requestId,
  });

  await notifyTripMembersFinancial({
    trip,
    actorId: userId,
    recipientIds: [payload.paidBy, ...participants.map((p) => p.userId)],
    type: NOTIFICATION_TYPES.EXPENSE_ADDED,
    title: `New expense on ${trip.title}`,
    message: `"${expense.title}" (${fromMinorUnits(amountMinor, currency)} ${currency}) was added.`,
    dedupePrefix: `expense-added:${expense._id}`,
  });

  const [budgetDoc, activeExpenses] = await Promise.all([
    TripBudget.findOne({ tripId: trip._id }).lean(),
    Expense.find({ tripId: trip._id, status: 'ACTIVE' }).lean(),
  ]);
  await checkAndNotifyBudgetThresholds({ trip, budgetDoc, activeExpenses });

  const userMap = await buildExpenseUserMap(trip, [expense]);
  return serializeExpense(expense, userMap);
}

export async function listExpenses({ tripId, userId, query }) {
  const { trip } = await loadTripWithAccess(
    tripId,
    userId,
    [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER],
    { allowArchivedMutation: true }
  );

  const filter = { tripId: trip._id };
  if (query.status) filter.status = query.status;
  if (query.category) filter.category = query.category;
  if (query.paidBy) filter.paidBy = query.paidBy;
  if (query.participantId) filter['participants.userId'] = query.participantId;
  if (query.paymentMethod) filter.paymentMethod = query.paymentMethod;

  if (query.startDate || query.endDate) {
    filter.expenseDate = {};
    if (query.startDate) filter.expenseDate.$gte = query.startDate;
    if (query.endDate) filter.expenseDate.$lte = query.endDate;
  }

  if (query.minAmount !== undefined || query.maxAmount !== undefined) {
    filter.amountMinor = {};
    if (query.minAmount !== undefined) filter.amountMinor.$gte = Math.round(query.minAmount * 100);
    if (query.maxAmount !== undefined) filter.amountMinor.$lte = Math.round(query.maxAmount * 100);
  }

  if (query.search) {
    const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [{ title: regex }, { description: regex }, { notes: regex }];
  }

  const sortMap = {
    date_desc: { expenseDate: -1, createdAt: -1 },
    date_asc: { expenseDate: 1, createdAt: 1 },
    amount_desc: { amountMinor: -1, expenseDate: -1 },
    amount_asc: { amountMinor: 1, expenseDate: -1 },
  };

  const page = Number(query.page || 1);
  const limit = Number(query.limit || 20);
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    Expense.find(filter)
      .sort(sortMap[query.sort] || sortMap.date_desc)
      .skip(skip)
      .limit(limit)
      .lean(),
    Expense.countDocuments(filter),
  ]);

  const userMap = await buildExpenseUserMap(trip, items);
  return {
    items: items.map((e) => serializeExpense(e, userMap)),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getExpenseById({ tripId, expenseId, userId }) {
  const { trip } = await loadTripWithAccess(
    tripId,
    userId,
    [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER],
    { allowArchivedMutation: true }
  );

  const expense = await Expense.findOne({ _id: expenseId, tripId: trip._id }).lean();
  if (!expense) {
    throw new AppError(404, 'EXPENSE_NOT_FOUND', 'Expense was not found for this trip.');
  }

  const userMap = await buildExpenseUserMap(trip, [expense]);
  return serializeExpense(expense, userMap);
}

export async function updateExpense({ tripId, expenseId, userId, userRole, payload, requestId }) {
  const { trip, memberRole } = await loadTripWithAccess(tripId, userId, [
    TRIP_MEMBER_ROLES.OWNER,
    TRIP_MEMBER_ROLES.EDITOR,
  ]);

  const expense = await Expense.findOne({ _id: expenseId, tripId: trip._id });
  if (!expense) {
    throw new AppError(404, 'EXPENSE_NOT_FOUND', 'Expense was not found for this trip.');
  }
  if (expense.status === 'VOIDED') {
    throw new AppError(400, 'EXPENSE_VOIDED', 'Voided expenses cannot be modified.');
  }
  if (!canModifyExpense(trip, memberRole, expense, userId)) {
    throw new AppError(
      403,
      'EXPENSE_FORBIDDEN',
      'Only the trip owner, creator, or payer can modify this expense.'
    );
  }
  if (payload.expectedVersion !== undefined && expense.__v !== payload.expectedVersion) {
    throw new AppError(
      409,
      'CONCURRENT_MODIFICATION',
      'This expense was updated by another member. Refresh and try again.'
    );
  }

  const nextCurrency = payload.currency ? payload.currency.toUpperCase() : expense.currency;
  const nextAmountMinor =
    payload.amount !== undefined
      ? toMinorUnits(payload.amount, nextCurrency)
      : payload.currency && payload.currency.toUpperCase() !== expense.currency
        ? toMinorUnits(fromMinorUnits(expense.amountMinor, expense.currency), nextCurrency)
        : expense.amountMinor;
  const nextSplitType = payload.splitType || expense.splitType;

  if (payload.paidBy !== undefined && !isMemberOfTrip(trip, payload.paidBy)) {
    throw new AppError(400, 'INVALID_PAYER', 'The payer must be an active member of this trip.');
  }

  const rawParticipants = payload.participants
    ? payload.participants
    : expense.participants.map((p) => ({
        userId: p.userId,
        shareMinor: p.shareMinor,
        percentage: p.percentageBps !== null ? p.percentageBps / 100 : undefined,
      }));

  for (const p of rawParticipants) {
    if (!isMemberOfTrip(trip, p.userId)) {
      throw new AppError(
        400,
        'INVALID_PARTICIPANT',
        'All expense participants must be active members of this trip.'
      );
    }
  }

  if (
    payload.amount !== undefined ||
    payload.currency !== undefined ||
    payload.splitType !== undefined ||
    payload.participants !== undefined
  ) {
    expense.participants = calculateExpenseShares({
      amountMinor: nextAmountMinor,
      currency: nextCurrency,
      splitType: nextSplitType,
      participants: rawParticipants,
    });
  }

  if (payload.title !== undefined) expense.title = payload.title;
  if (payload.description !== undefined) expense.description = payload.description;
  if (payload.category !== undefined) expense.category = payload.category;
  if (payload.expenseDate !== undefined) expense.expenseDate = payload.expenseDate;
  if (payload.paidBy !== undefined) expense.paidBy = payload.paidBy;
  if (payload.paymentMethod !== undefined) expense.paymentMethod = payload.paymentMethod;
  if (payload.notes !== undefined) expense.notes = payload.notes;
  expense.currency = nextCurrency;
  expense.amountMinor = nextAmountMinor;
  expense.splitType = nextSplitType;

  await expense.save();

  await recordAuditLog({
    actorId: userId,
    actorRole: userRole,
    action: AUDIT_ACTIONS.EXPENSE_UPDATED,
    entityType: AUDIT_ENTITY_TYPES.EXPENSE,
    entityId: String(expense._id),
    changedFields: Object.keys(payload),
    metadata: { tripId: String(trip._id), currency: expense.currency },
    requestId,
  });

  await notifyTripMembersFinancial({
    trip,
    actorId: userId,
    recipientIds: [expense.paidBy, ...expense.participants.map((p) => p.userId)],
    type: NOTIFICATION_TYPES.EXPENSE_UPDATED,
    title: `Expense updated on ${trip.title}`,
    message: `"${expense.title}" was updated.`,
  });

  const userMap = await buildExpenseUserMap(trip, [expense]);
  return serializeExpense(expense, userMap);
}

export async function voidExpense({ tripId, expenseId, userId, userRole, requestId }) {
  const { trip, memberRole } = await loadTripWithAccess(tripId, userId, [
    TRIP_MEMBER_ROLES.OWNER,
    TRIP_MEMBER_ROLES.EDITOR,
  ]);

  const expense = await Expense.findOne({ _id: expenseId, tripId: trip._id });
  if (!expense) {
    throw new AppError(404, 'EXPENSE_NOT_FOUND', 'Expense was not found for this trip.');
  }
  if (!canModifyExpense(trip, memberRole, expense, userId)) {
    throw new AppError(
      403,
      'EXPENSE_FORBIDDEN',
      'Only the trip owner, creator, or payer can void this expense.'
    );
  }
  if (expense.status === 'VOIDED') {
    const userMap = await buildExpenseUserMap(trip, [expense]);
    return serializeExpense(expense, userMap);
  }

  expense.status = 'VOIDED';
  expense.voidedAt = new Date();
  expense.voidedBy = userId;
  await expense.save();

  await recordAuditLog({
    actorId: userId,
    actorRole: userRole,
    action: AUDIT_ACTIONS.EXPENSE_VOIDED,
    entityType: AUDIT_ENTITY_TYPES.EXPENSE,
    entityId: String(expense._id),
    changedFields: ['status', 'voidedAt', 'voidedBy'],
    metadata: { tripId: String(trip._id), title: expense.title },
    requestId,
  });

  await notifyTripMembersFinancial({
    trip,
    actorId: userId,
    recipientIds: [expense.paidBy, ...expense.participants.map((p) => p.userId)],
    type: NOTIFICATION_TYPES.EXPENSE_VOIDED,
    title: `Expense voided on ${trip.title}`,
    message: `"${expense.title}" was voided and removed from active trip balances.`,
    dedupePrefix: `expense-voided:${expense._id}`,
  });

  const userMap = await buildExpenseUserMap(trip, [expense]);
  return serializeExpense(expense, userMap);
}

export async function uploadExpenseReceipt({
  tripId,
  expenseId,
  userId,
  userRole,
  file,
  requestId,
}) {
  const { trip, memberRole } = await loadTripWithAccess(tripId, userId, [
    TRIP_MEMBER_ROLES.OWNER,
    TRIP_MEMBER_ROLES.EDITOR,
  ]);

  const expense = await Expense.findOne({ _id: expenseId, tripId: trip._id });
  if (!expense) {
    throw new AppError(404, 'EXPENSE_NOT_FOUND', 'Expense was not found for this trip.');
  }
  if (expense.status === 'VOIDED') {
    throw new AppError(400, 'EXPENSE_VOIDED', 'Cannot attach receipt to a voided expense.');
  }
  if (!canModifyExpense(trip, memberRole, expense, userId)) {
    throw new AppError(
      403,
      'EXPENSE_FORBIDDEN',
      'Only the trip owner, creator, or payer can upload a receipt for this expense.'
    );
  }

  const uploaded = await uploadPrivateExpenseReceipt({
    file,
    actorId: userId,
    actorRole: userRole,
    tripId: String(trip._id),
    requestId,
  });

  const previousPublicId = expense.receipt?.publicId;
  expense.receipt = {
    mediaAssetId: uploaded.mediaAssetId,
    publicId: uploaded.publicId,
    originalFilename: uploaded.originalFilename,
    mimeType: uploaded.mimeType,
    bytes: uploaded.bytes,
  };

  try {
    await expense.save();
  } catch (err) {
    await deletePrivateMediaAsset({ publicId: uploaded.publicId });
    throw err;
  }

  if (previousPublicId && previousPublicId !== uploaded.publicId) {
    await deletePrivateMediaAsset({ publicId: previousPublicId });
  }

  const userMap = await buildExpenseUserMap(trip, [expense]);
  return serializeExpense(expense, userMap);
}

export async function getExpenseReceiptAccess({ tripId, expenseId, userId }) {
  const { trip } = await loadTripWithAccess(
    tripId,
    userId,
    [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER],
    { allowArchivedMutation: true }
  );

  const expense = await Expense.findOne({ _id: expenseId, tripId: trip._id }).lean();
  if (!expense || !expense.receipt?.publicId) {
    throw new AppError(404, 'RECEIPT_NOT_FOUND', 'No receipt is attached to this expense.');
  }

  return buildAuthorizedPrivateDocAccess({
    provider: expense.receipt.publicId.includes('/mock_') ? 'mock' : 'cloudinary',
    publicId: expense.receipt.publicId,
    originalFilename: expense.receipt.originalFilename,
    mimeType: expense.receipt.mimeType,
    bytes: expense.receipt.bytes,
  });
}

export async function deleteExpenseReceipt({ tripId, expenseId, userId, userRole, requestId }) {
  const { trip, memberRole } = await loadTripWithAccess(tripId, userId, [
    TRIP_MEMBER_ROLES.OWNER,
    TRIP_MEMBER_ROLES.EDITOR,
  ]);

  const expense = await Expense.findOne({ _id: expenseId, tripId: trip._id });
  if (!expense || !expense.receipt?.publicId) {
    throw new AppError(404, 'RECEIPT_NOT_FOUND', 'No receipt is attached to this expense.');
  }
  if (!canModifyExpense(trip, memberRole, expense, userId)) {
    throw new AppError(
      403,
      'EXPENSE_FORBIDDEN',
      'Only the trip owner, creator, or payer can remove this receipt.'
    );
  }

  const oldPublicId = expense.receipt.publicId;
  expense.receipt = null;
  await expense.save();
  await deletePrivateMediaAsset({ publicId: oldPublicId });

  await recordAuditLog({
    actorId: userId,
    actorRole: userRole,
    action: AUDIT_ACTIONS.RECEIPT_DELETED,
    entityType: AUDIT_ENTITY_TYPES.EXPENSE,
    entityId: String(expense._id),
    changedFields: ['receipt'],
    metadata: { tripId: String(trip._id) },
    requestId,
  });

  const userMap = await buildExpenseUserMap(trip, [expense]);
  return serializeExpense(expense, userMap);
}

async function resolveAuthoritativeBudget(trip) {
  const budgetDoc = await TripBudget.findOne({ tripId: trip._id }).lean();
  if (budgetDoc) {
    return {
      isConfigured: true,
      currency: budgetDoc.currency,
      totalBudgetMinor: budgetDoc.totalBudgetMinor,
      categoryAllocations: budgetDoc.categoryAllocations || [],
      notes: budgetDoc.notes || '',
      updatedAt: budgetDoc.updatedAt,
    };
  }
  const fallbackCurrency = trip.budget?.currency || 'USD';
  const fallbackTotal = Number(trip.budget?.estimatedTotal || 0);
  return {
    isConfigured: fallbackTotal > 0,
    currency: fallbackCurrency,
    totalBudgetMinor: toMinorUnits(fallbackTotal, fallbackCurrency),
    categoryAllocations: [],
    notes: '',
    updatedAt: trip.updatedAt,
  };
}

export async function getAuthoritativeBudget({ tripId, userId }) {
  const { trip } = await loadTripWithAccess(
    tripId,
    userId,
    [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER],
    { allowArchivedMutation: true }
  );

  const [budgetConfig, activeExpenses, activities] = await Promise.all([
    resolveAuthoritativeBudget(trip),
    Expense.find({ tripId: trip._id, status: 'ACTIVE' }).lean(),
    ItineraryActivity.find({ tripId: trip._id, isUnscheduledOutOfRange: false })
      .select('estimatedCost currency')
      .lean(),
  ]);

  const currency = budgetConfig.currency;
  const totalBudget = fromMinorUnits(budgetConfig.totalBudgetMinor, currency);

  const spentByCategory = new Map();
  let actualSpentMinor = 0;
  for (const exp of activeExpenses) {
    if (exp.currency !== currency) continue;
    actualSpentMinor += exp.amountMinor;
    spentByCategory.set(
      exp.category,
      (spentByCategory.get(exp.category) || 0) + Number(exp.amountMinor || 0)
    );
  }

  const allocMap = new Map(
    (budgetConfig.categoryAllocations || []).map((c) => [c.category, c.allocatedMinor])
  );

  let totalAllocatedMinor = 0;
  const categories = EXPENSE_CATEGORIES.map((category) => {
    const allocatedMinor = allocMap.get(category) || 0;
    const spentMinor = spentByCategory.get(category) || 0;
    totalAllocatedMinor += allocatedMinor;
    return {
      category,
      currency,
      allocatedMinor,
      allocated: fromMinorUnits(allocatedMinor, currency),
      spentMinor,
      spent: fromMinorUnits(spentMinor, currency),
      remainingMinor: allocatedMinor - spentMinor,
      remaining: fromMinorUnits(allocatedMinor - spentMinor, currency),
      isOverAllocated: allocatedMinor > 0 && spentMinor > allocatedMinor,
    };
  }).filter((c) => c.allocatedMinor > 0 || c.spentMinor > 0);

  const unallocatedMinor = Math.max(0, budgetConfig.totalBudgetMinor - totalAllocatedMinor);
  const remainingBudgetMinor = budgetConfig.totalBudgetMinor - actualSpentMinor;
  const utilizationPercent =
    budgetConfig.totalBudgetMinor > 0
      ? Math.round((actualSpentMinor / budgetConfig.totalBudgetMinor) * 1000) / 10
      : 0;

  // Planned itinerary estimates (kept distinct from actual expenses)
  const plannedEstimatedMinor = activities
    .filter((a) => (a.currency || currency) === currency)
    .reduce((sum, a) => sum + toMinorUnits(a.estimatedCost || 0, currency), 0);

  return {
    isConfigured: budgetConfig.isConfigured,
    currency,
    totalBudgetMinor: budgetConfig.totalBudgetMinor,
    totalBudget,
    estimatedTotal: totalBudget,
    totalAllocatedMinor,
    totalAllocated: fromMinorUnits(totalAllocatedMinor, currency),
    unallocatedMinor,
    unallocated: fromMinorUnits(unallocatedMinor, currency),
    actualSpentMinor,
    actualSpent: fromMinorUnits(actualSpentMinor, currency),
    remainingBudgetMinor,
    remainingBudget: fromMinorUnits(remainingBudgetMinor, currency),
    utilizationPercent,
    isOverBudget: budgetConfig.totalBudgetMinor > 0 && actualSpentMinor > budgetConfig.totalBudgetMinor,
    totalEstimatedActivityCost: fromMinorUnits(plannedEstimatedMinor, currency),
    remainingEstimatedBudget: fromMinorUnits(
      budgetConfig.totalBudgetMinor - plannedEstimatedMinor,
      currency
    ),
    categories,
    notes: budgetConfig.notes,
    updatedAt: budgetConfig.updatedAt,
  };
}

export async function upsertAuthoritativeBudget({
  tripId,
  userId,
  userRole,
  payload,
  requestId,
}) {
  const { trip } = await loadTripWithAccess(tripId, userId, [TRIP_MEMBER_ROLES.OWNER]);

  const currency = payload.currency.toUpperCase();
  const totalBudgetMinor = toMinorUnits(payload.totalBudget, currency);

  const seenCats = new Set();
  let allocatedSum = 0;
  const categoryAllocations = [];
  for (const item of payload.categoryAllocations || []) {
    if (seenCats.has(item.category)) {
      throw new AppError(400, 'DUPLICATE_CATEGORY_ALLOCATION', `Duplicate category: ${item.category}`);
    }
    seenCats.add(item.category);
    const allocatedMinor = toMinorUnits(item.allocated, currency);
    allocatedSum += allocatedMinor;
    if (allocatedMinor > 0) {
      categoryAllocations.push({ category: item.category, allocatedMinor });
    }
  }

  if (allocatedSum > totalBudgetMinor) {
    throw new AppError(
      400,
      'ALLOCATIONS_EXCEED_TOTAL',
      `Category allocations (${fromMinorUnits(allocatedSum, currency)} ${currency}) cannot exceed total budget (${fromMinorUnits(totalBudgetMinor, currency)} ${currency}).`
    );
  }

  await withOptionalTransaction(async (session) => {
    const opts = session ? { session } : {};
    const existing = await TripBudget.findOne({ tripId: trip._id }, null, opts);
    if (existing) {
      existing.totalBudgetMinor = totalBudgetMinor;
      existing.currency = currency;
      existing.categoryAllocations = categoryAllocations;
      existing.notes = payload.notes || '';
      existing.updatedBy = userId;
      await existing.save(opts);
    } else {
      await TripBudget.create(
        [
          {
            tripId: trip._id,
            totalBudgetMinor,
            currency,
            categoryAllocations,
            notes: payload.notes || '',
            createdBy: userId,
            updatedBy: userId,
          },
        ],
        opts
      );
    }

    // Keep Trip.budget synchronized as single source of truth
    trip.budget = {
      estimatedTotal: fromMinorUnits(totalBudgetMinor, currency),
      currency,
      allocationPreferences: categoryAllocations.map((c) => c.category),
    };
    await trip.save(opts);
  });

  await recordAuditLog({
    actorId: userId,
    actorRole: userRole,
    action: AUDIT_ACTIONS.TRIP_BUDGET_UPDATED,
    entityType: AUDIT_ENTITY_TYPES.TRIP_BUDGET,
    entityId: String(trip._id),
    changedFields: ['totalBudgetMinor', 'currency', 'categoryAllocations'],
    metadata: { currency, totalBudget: payload.totalBudget },
    requestId,
  });

  await notifyTripMembersFinancial({
    trip,
    actorId: userId,
    recipientIds: (trip.members || []).map((m) => m.userId),
    type: NOTIFICATION_TYPES.BUDGET_UPDATED,
    title: `Trip budget updated on ${trip.title}`,
    message: `Trip budget is now ${payload.totalBudget} ${currency}.`,
  });

  return getAuthoritativeBudget({ tripId, userId });
}

export async function getFinancialSummary({ tripId, userId }) {
  const { trip } = await loadTripWithAccess(
    tripId,
    userId,
    [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER],
    { allowArchivedMutation: true }
  );

  const [budget, allExpenses, activeExpenses, settlements] = await Promise.all([
    getAuthoritativeBudget({ tripId, userId }),
    Expense.find({ tripId: trip._id }).lean(),
    Expense.find({ tripId: trip._id, status: 'ACTIVE' }).lean(),
    Settlement.find({ tripId: trip._id, status: 'RECORDED' }).lean(),
  ]);

  const spendingByCurrencyMap = new Map();
  const dailyMap = new Map();
  const categoryMap = new Map();

  for (const exp of activeExpenses) {
    const cur = exp.currency;
    spendingByCurrencyMap.set(cur, (spendingByCurrencyMap.get(cur) || 0) + exp.amountMinor);

    const dateKey = new Date(exp.expenseDate).toISOString().slice(0, 10);
    const dKey = `${cur}:${dateKey}`;
    const prevDay = dailyMap.get(dKey) || { date: dateKey, currency: cur, totalMinor: 0, count: 0 };
    prevDay.totalMinor += exp.amountMinor;
    prevDay.count += 1;
    dailyMap.set(dKey, prevDay);

    const cKey = `${cur}:${exp.category}`;
    const prevCat = categoryMap.get(cKey) || {
      category: exp.category,
      currency: cur,
      spentMinor: 0,
      count: 0,
    };
    prevCat.spentMinor += exp.amountMinor;
    prevCat.count += 1;
    categoryMap.set(cKey, prevCat);
  }

  const allocMap = new Map(
    (budget.categories || []).map((c) => [`${budget.currency}:${c.category}`, c.allocatedMinor])
  );

  const categoryBreakdown = Array.from(categoryMap.values()).map((item) => {
    const allocatedMinor = allocMap.get(`${item.currency}:${item.category}`) || 0;
    return {
      category: item.category,
      currency: item.currency,
      spentMinor: item.spentMinor,
      spent: fromMinorUnits(item.spentMinor, item.currency),
      allocatedMinor,
      allocated: fromMinorUnits(allocatedMinor, item.currency),
      count: item.count,
    };
  });

  const dailySpending = Array.from(dailyMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({
      date: d.date,
      currency: d.currency,
      totalMinor: d.totalMinor,
      total: fromMinorUnits(d.totalMinor, d.currency),
      count: d.count,
    }));

  const userMap = await buildExpenseUserMap(trip, activeExpenses, settlements);
  const memberIds = (trip.members || []).map((m) => String(m.userId));
  const balancesByCurrency = computeBalancesAndSettlements({
    expenses: activeExpenses,
    settlements,
    memberIds,
  }).map((bucket) => ({
    currency: bucket.currency,
    members: bucket.members.map((m) => ({
      ...m,
      name: userMap.get(m.userId)?.name || 'Member',
      email: userMap.get(m.userId)?.email || '',
    })),
    suggestedSettlements: bucket.suggestedSettlements.map((s) => ({
      ...s,
      fromUserName: userMap.get(s.fromUserId)?.name || 'Member',
      toUserName: userMap.get(s.toUserId)?.name || 'Member',
    })),
  }));

  const intelligence = evaluateBudgetIntelligence({
    trip,
    budgetConfig: budget,
    activeExpenses,
    dailySpending,
    categoryBreakdown,
  });

  const totalByCurrency = Array.from(spendingByCurrencyMap.entries()).map(([currency, totalMinor]) => {
    const daysWithSpend = dailySpending.filter((d) => d.currency === currency).length;
    const avgDailyMinor = daysWithSpend > 0 ? Math.round(totalMinor / daysWithSpend) : 0;
    return {
      currency,
      totalMinor,
      total: fromMinorUnits(totalMinor, currency),
      averageDailyMinor: avgDailyMinor,
      averageDaily: fromMinorUnits(avgDailyMinor, currency),
    };
  });

  return {
    budget,
    counts: {
      totalTransactions: allExpenses.length,
      activeExpenses: activeExpenses.length,
      voidedExpenses: allExpenses.length - activeExpenses.length,
      recordedSettlements: settlements.length,
    },
    totalByCurrency,
    categoryBreakdown,
    dailySpending,
    balancesByCurrency,
    intelligence,
  };
}

export async function recordSettlement({ tripId, userId, userRole, payload, requestId }) {
  const { trip } = await loadTripWithAccess(tripId, userId, [
    TRIP_MEMBER_ROLES.OWNER,
    TRIP_MEMBER_ROLES.EDITOR,
  ]);

  if (!isMemberOfTrip(trip, payload.fromUserId) || !isMemberOfTrip(trip, payload.toUserId)) {
    throw new AppError(
      400,
      'INVALID_SETTLEMENT_MEMBER',
      'Both settlement participants must be active members of this trip.'
    );
  }

  const currency = payload.currency.toUpperCase();
  const amountMinor = toMinorUnits(payload.amount, currency);

  const settlement = await Settlement.create({
    tripId: trip._id,
    fromUserId: payload.fromUserId,
    toUserId: payload.toUserId,
    amountMinor,
    currency,
    settlementDate: payload.settlementDate || new Date(),
    paymentMethod: payload.paymentMethod || 'BANK_TRANSFER',
    reference: payload.reference || '',
    notes: payload.notes || '',
    recordedBy: userId,
    status: 'RECORDED',
  });

  await recordAuditLog({
    actorId: userId,
    actorRole: userRole,
    action: AUDIT_ACTIONS.SETTLEMENT_RECORDED,
    entityType: AUDIT_ENTITY_TYPES.SETTLEMENT,
    entityId: String(settlement._id),
    changedFields: ['fromUserId', 'toUserId', 'amountMinor', 'currency'],
    metadata: { tripId: String(trip._id), currency },
    requestId,
  });

  const userMap = await buildExpenseUserMap(trip, [], [settlement]);
  const serialized = serializeSettlement(settlement, userMap);

  await notifyTripMembersFinancial({
    trip,
    actorId: userId,
    recipientIds: [payload.fromUserId, payload.toUserId],
    type: NOTIFICATION_TYPES.SETTLEMENT_RECORDED,
    title: `Settlement recorded on ${trip.title}`,
    message: `${serialized.fromUserName} recorded ${serialized.amount} ${currency} to ${serialized.toUserName}.`,
    dedupePrefix: `settlement-recorded:${settlement._id}`,
  });

  return serialized;
}

export async function listSettlements({ tripId, userId, query = {} }) {
  const { trip } = await loadTripWithAccess(
    tripId,
    userId,
    [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER],
    { allowArchivedMutation: true }
  );

  const filter = { tripId: trip._id };
  if (query.status) filter.status = query.status;

  const items = await Settlement.find(filter).sort({ settlementDate: -1, createdAt: -1 }).lean();
  const userMap = await buildExpenseUserMap(trip, [], items);
  return items.map((s) => serializeSettlement(s, userMap));
}

export async function getSettlementById({ tripId, settlementId, userId }) {
  const { trip } = await loadTripWithAccess(
    tripId,
    userId,
    [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER],
    { allowArchivedMutation: true }
  );

  const settlement = await Settlement.findOne({ _id: settlementId, tripId: trip._id }).lean();
  if (!settlement) {
    throw new AppError(404, 'SETTLEMENT_NOT_FOUND', 'Settlement record not found for this trip.');
  }

  const userMap = await buildExpenseUserMap(trip, [], [settlement]);
  return serializeSettlement(settlement, userMap);
}

export async function voidSettlement({ tripId, settlementId, userId, userRole, requestId }) {
  const { trip, memberRole } = await loadTripWithAccess(tripId, userId, [
    TRIP_MEMBER_ROLES.OWNER,
    TRIP_MEMBER_ROLES.EDITOR,
  ]);

  const settlement = await Settlement.findOne({ _id: settlementId, tripId: trip._id });
  if (!settlement) {
    throw new AppError(404, 'SETTLEMENT_NOT_FOUND', 'Settlement record not found for this trip.');
  }
  if (
    memberRole !== TRIP_MEMBER_ROLES.OWNER &&
    String(settlement.recordedBy) !== String(userId) &&
    String(settlement.fromUserId) !== String(userId)
  ) {
    throw new AppError(
      403,
      'SETTLEMENT_FORBIDDEN',
      'Only the trip owner, recorder, or sender can void this settlement.'
    );
  }
  if (settlement.status === 'VOIDED') {
    const userMap = await buildExpenseUserMap(trip, [], [settlement]);
    return serializeSettlement(settlement, userMap);
  }

  settlement.status = 'VOIDED';
  settlement.voidedAt = new Date();
  settlement.voidedBy = userId;
  await settlement.save();

  await recordAuditLog({
    actorId: userId,
    actorRole: userRole,
    action: AUDIT_ACTIONS.SETTLEMENT_VOIDED,
    entityType: AUDIT_ENTITY_TYPES.SETTLEMENT,
    entityId: String(settlement._id),
    changedFields: ['status', 'voidedAt', 'voidedBy'],
    metadata: { tripId: String(trip._id) },
    requestId,
  });

  await notifyTripMembersFinancial({
    trip,
    actorId: userId,
    recipientIds: [settlement.fromUserId, settlement.toUserId],
    type: NOTIFICATION_TYPES.SETTLEMENT_VOIDED,
    title: `Settlement voided on ${trip.title}`,
    message: `A recorded ${settlement.currency} settlement was voided and balances were recalculated.`,
    dedupePrefix: `settlement-voided:${settlement._id}`,
  });

  const userMap = await buildExpenseUserMap(trip, [], [settlement]);
  return serializeSettlement(settlement, userMap);
}

const CSV_FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;
const CSV_PADDED_FORMULA_REGEX = /^ +[=+\-@\t\r]/;

export function sanitizeCsvCell(value, { isNumeric = false } = {}) {
  if (value === null || value === undefined) return '""';
  if (isNumeric && typeof value === 'number' && Number.isFinite(value)) {
    return `"${String(value)}"`;
  }
  const str = String(value);
  const safe =
    CSV_FORMULA_PREFIX_REGEX.test(str) || CSV_PADDED_FORMULA_REGEX.test(str)
      ? `'${str}`
      : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function exportExpensesCsv({ tripId, userId }) {
  const { trip } = await loadTripWithAccess(
    tripId,
    userId,
    [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER],
    { allowArchivedMutation: true }
  );

  const expenses = await Expense.find({ tripId: trip._id }).sort({ expenseDate: 1 }).lean();
  const userMap = await buildExpenseUserMap(trip, expenses);

  const headers = [
    'Expense ID',
    'Date',
    'Title',
    'Category',
    'Amount',
    'Currency',
    'Paid By',
    'Split Type',
    'Payment Method',
    'Status',
    'Participants',
  ];

  const rows = expenses.map((e) => {
    const serialized = serializeExpense(e, userMap);
    const participantsSummary = serialized.participants
      .map((p) => `${p.name}: ${p.share} ${serialized.currency}`)
      .join('; ');
    return [
      sanitizeCsvCell(serialized.id),
      sanitizeCsvCell(new Date(serialized.expenseDate).toISOString().slice(0, 10)),
      sanitizeCsvCell(serialized.title),
      sanitizeCsvCell(serialized.category),
      sanitizeCsvCell(serialized.amount, { isNumeric: true }),
      sanitizeCsvCell(serialized.currency),
      sanitizeCsvCell(serialized.paidByName),
      sanitizeCsvCell(serialized.splitType),
      sanitizeCsvCell(serialized.paymentMethod),
      sanitizeCsvCell(serialized.status),
      sanitizeCsvCell(participantsSummary),
    ].join(',');
  });

  return {
    filename: `wanderwise-trip-${trip.tripCode || trip._id}-expenses.csv`,
    csv: [headers.map((h) => sanitizeCsvCell(h)).join(','), ...rows].join('\n'),
  };
}
