import { apiRequest } from '@/services/apiClient';

export const EXPENSE_CATEGORIES = [
  'ACCOMMODATION',
  'TRANSPORTATION',
  'FOOD',
  'ACTIVITIES',
  'SHOPPING',
  'TICKETS',
  'FUEL',
  'PARKING',
  'MEDICAL',
  'COMMUNICATION',
  'INSURANCE',
  'OTHER',
];

export const PAYMENT_METHODS = ['CASH', 'CARD', 'UPI', 'BANK_TRANSFER', 'OTHER'];

export const SPLIT_TYPES = ['EQUAL', 'EXACT', 'PERCENTAGE'];

const CURRENCY_DECIMALS = { JPY: 0 };

export function getDecimals(currency = 'USD') {
  return CURRENCY_DECIMALS[String(currency || 'USD').toUpperCase()] ?? 2;
}

export function toMinor(amount, currency = 'USD') {
  const num = Number(amount);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 10 ** getDecimals(currency));
}

export function fromMinor(minor, currency = 'USD') {
  const d = getDecimals(currency);
  return Number((Number(minor || 0) / 10 ** d).toFixed(d));
}

export function computeSplitPreview({ amount, currency = 'USD', splitType, participants = [] }) {
  const totalMinor = toMinor(amount, currency);
  if (totalMinor <= 0 || participants.length === 0) {
    return { valid: false, totalMinor, shares: [], error: 'Enter a positive amount and select participants.' };
  }

  if (splitType === 'EQUAL') {
    const base = Math.floor(totalMinor / participants.length);
    const rem = totalMinor % participants.length;
    const shares = participants.map((p, idx) => ({
      userId: p.userId,
      name: p.name,
      shareMinor: base + (idx < rem ? 1 : 0),
      share: fromMinor(base + (idx < rem ? 1 : 0), currency),
    }));
    return { valid: true, totalMinor, shares, error: '' };
  }

  if (splitType === 'EXACT') {
    let sumMinor = 0;
    const shares = participants.map((p) => {
      const m = toMinor(p.amount || 0, currency);
      sumMinor += m;
      return { userId: p.userId, name: p.name, shareMinor: m, share: fromMinor(m, currency) };
    });
    const diff = totalMinor - sumMinor;
    return {
      valid: diff === 0,
      totalMinor,
      shares,
      error: diff === 0 ? '' : `Exact shares differ from total by ${fromMinor(Math.abs(diff), currency)} ${currency}.`,
    };
  }

  if (splitType === 'PERCENTAGE') {
    let totalBps = 0;
    const items = participants.map((p, idx) => {
      const bps = Math.round(Number(p.percentage || 0) * 100);
      totalBps += bps;
      const num = totalMinor * bps;
      return {
        idx,
        userId: p.userId,
        name: p.name,
        bps,
        shareMinor: Math.floor(num / 10000),
        rem: num % 10000,
      };
    });
    if (totalBps !== 10000) {
      return {
        valid: false,
        totalMinor,
        shares: items.map((i) => ({ ...i, share: fromMinor(i.shareMinor, currency) })),
        error: `Percentages must total 100% (currently ${(totalBps / 100).toFixed(2)}%).`,
      };
    }
    const allocated = items.reduce((s, i) => s + i.shareMinor, 0);
    const leftover = totalMinor - allocated;
    const sorted = [...items].sort((a, b) => b.rem - a.rem || a.idx - b.idx);
    for (let i = 0; i < leftover; i += 1) {
      sorted[i % sorted.length].shareMinor += 1;
    }
    return {
      valid: true,
      totalMinor,
      shares: items.map((i) => ({
        userId: i.userId,
        name: i.name,
        shareMinor: i.shareMinor,
        share: fromMinor(i.shareMinor, currency),
      })),
      error: '',
    };
  }

  return { valid: false, totalMinor, shares: [], error: 'Unsupported split type.' };
}

function toQueryString(params = {}) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      sp.set(k, String(v).trim());
    }
  });
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export function fetchExpenses(tripId, params = {}) {
  return apiRequest(`/trips/${tripId}/expenses${toQueryString(params)}`);
}

export function fetchExpenseById(tripId, expenseId) {
  return apiRequest(`/trips/${tripId}/expenses/${expenseId}`);
}

export function createExpense(tripId, payload) {
  return apiRequest(`/trips/${tripId}/expenses`, { method: 'POST', body: payload });
}

export function updateExpense(tripId, expenseId, payload) {
  return apiRequest(`/trips/${tripId}/expenses/${expenseId}`, { method: 'PATCH', body: payload });
}

export function voidExpense(tripId, expenseId) {
  return apiRequest(`/trips/${tripId}/expenses/${expenseId}`, { method: 'DELETE' });
}

export function uploadExpenseReceipt(tripId, expenseId, file) {
  const formData = new FormData();
  formData.append('receipt', file);
  return apiRequest(`/trips/${tripId}/expenses/${expenseId}/receipt`, {
    method: 'POST',
    body: formData,
  });
}

export function fetchExpenseReceipt(tripId, expenseId) {
  return apiRequest(`/trips/${tripId}/expenses/${expenseId}/receipt`);
}

export function deleteExpenseReceipt(tripId, expenseId) {
  return apiRequest(`/trips/${tripId}/expenses/${expenseId}/receipt`, { method: 'DELETE' });
}

export function fetchFinancialSummary(tripId) {
  return apiRequest(`/trips/${tripId}/expenses/summary`);
}

export function upsertTripBudget(tripId, payload) {
  return apiRequest(`/trips/${tripId}/budget`, { method: 'PUT', body: payload });
}

export function recordSettlement(tripId, payload) {
  return apiRequest(`/trips/${tripId}/expenses/settlements`, { method: 'POST', body: payload });
}

export function listSettlements(tripId, params = {}) {
  return apiRequest(`/trips/${tripId}/expenses/settlements${toQueryString(params)}`);
}

export function voidSettlement(tripId, settlementId) {
  return apiRequest(`/trips/${tripId}/expenses/settlements/${settlementId}/void`, {
    method: 'POST',
  });
}
