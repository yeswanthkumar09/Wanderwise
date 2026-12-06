import { AppError } from '../../utils/AppError.js';
import { CURRENCY_DECIMALS, getCurrencyDecimals } from '../../utils/currency.js';

export { CURRENCY_DECIMALS, getCurrencyDecimals };

export function toMinorUnits(amount, currency = 'USD') {
  const num = Number(amount);
  if (!Number.isFinite(num)) {
    throw new AppError(400, 'INVALID_AMOUNT', 'Monetary amount must be a valid finite number.');
  }
  const factor = 10 ** getCurrencyDecimals(currency);
  return Math.round(num * factor);
}

export function fromMinorUnits(minorUnits, currency = 'USD') {
  const decimals = getCurrencyDecimals(currency);
  const factor = 10 ** decimals;
  return Number((Number(minorUnits || 0) / factor).toFixed(decimals));
}

/**
 * Deterministically computes participant shares in integer minor units for EQUAL, EXACT, or PERCENTAGE splits.
 * Never creates or loses minor units due to rounding.
 */
export function calculateExpenseShares({ amountMinor, currency = 'USD', splitType, participants }) {
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new AppError(400, 'INVALID_AMOUNT', 'Expense amount must be greater than zero.');
  }
  if (!Array.isArray(participants) || participants.length === 0) {
    throw new AppError(400, 'PARTICIPANTS_REQUIRED', 'At least one participant is required.');
  }

  const seen = new Set();
  for (const p of participants) {
    const uid = String(p.userId);
    if (seen.has(uid)) {
      throw new AppError(400, 'DUPLICATE_PARTICIPANT', 'Duplicate participant user IDs are not allowed.');
    }
    seen.add(uid);
  }

  if (splitType === 'EQUAL') {
    const count = participants.length;
    const base = Math.floor(amountMinor / count);
    const remainder = amountMinor % count;

    return participants.map((p, idx) => ({
      userId: p.userId,
      shareMinor: base + (idx < remainder ? 1 : 0),
      percentageBps: null,
    }));
  }

  if (splitType === 'EXACT') {
    let sumMinor = 0;
    const computed = participants.map((p) => {
      const shareMinor =
        p.shareMinor !== undefined && p.shareMinor !== null
          ? Number(p.shareMinor)
          : toMinorUnits(p.amount ?? 0, currency);
      if (!Number.isInteger(shareMinor) || shareMinor < 0) {
        throw new AppError(400, 'INVALID_EXACT_SHARE', 'Exact split shares must be non-negative.');
      }
      sumMinor += shareMinor;
      return {
        userId: p.userId,
        shareMinor,
        percentageBps: null,
      };
    });

    if (sumMinor !== amountMinor) {
      throw new AppError(
        400,
        'INVALID_SPLIT_SUM',
        `Exact split shares (${fromMinorUnits(sumMinor, currency)} ${currency}) must equal the total expense (${fromMinorUnits(amountMinor, currency)} ${currency}).`
      );
    }

    return computed;
  }

  if (splitType === 'PERCENTAGE') {
    let totalBps = 0;
    const items = participants.map((p, idx) => {
      const pct = Number(p.percentage);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
        throw new AppError(400, 'INVALID_PERCENTAGE', 'Split percentages must be between 0 and 100.');
      }
      const bps = Math.round(pct * 100);
      totalBps += bps;
      const numerator = amountMinor * bps;
      const floorShare = Math.floor(numerator / 10000);
      const remainderWeight = numerator % 10000;
      return {
        idx,
        userId: p.userId,
        bps,
        shareMinor: floorShare,
        remainderWeight,
      };
    });

    if (totalBps !== 10000) {
      throw new AppError(
        400,
        'INVALID_PERCENTAGE_SUM',
        `Percentage split must total 100% (currently ${(totalBps / 100).toFixed(2)}%).`
      );
    }

    const allocated = items.reduce((s, item) => s + item.shareMinor, 0);
    let leftover = amountMinor - allocated;

    // Distribute remaining minor units deterministically by largest remainder, then original index
    const byRemainder = [...items].sort(
      (a, b) => b.remainderWeight - a.remainderWeight || a.idx - b.idx
    );
    for (let i = 0; i < leftover; i += 1) {
      byRemainder[i % byRemainder.length].shareMinor += 1;
    }

    return items.map((item) => ({
      userId: item.userId,
      shareMinor: item.shareMinor,
      percentageBps: item.bps,
    }));
  }

  throw new AppError(400, 'INVALID_SPLIT_TYPE', 'Unsupported split type.');
}

/**
 * Computes member balances and minimal suggested settlement transfers per currency
 * from persisted ACTIVE expenses and RECORDED settlements.
 */
export function computeBalancesAndSettlements({
  expenses = [],
  settlements = [],
  memberIds = [],
}) {
  const currenciesSet = new Set();
  for (const e of expenses) {
    if (e.status === 'ACTIVE') currenciesSet.add(e.currency);
  }
  for (const s of settlements) {
    if (s.status === 'RECORDED') currenciesSet.add(s.currency);
  }

  const byCurrency = [];

  for (const currency of Array.from(currenciesSet).sort()) {
    const ledger = new Map();
    const ensureMember = (uid) => {
      const id = String(uid);
      if (!ledger.has(id)) {
        ledger.set(id, {
          userId: id,
          paidMinor: 0,
          shareMinor: 0,
          settledSentMinor: 0,
          settledReceivedMinor: 0,
          netBalanceMinor: 0,
        });
      }
      return ledger.get(id);
    };

    for (const uid of memberIds) {
      ensureMember(uid);
    }

    for (const exp of expenses) {
      if (exp.status !== 'ACTIVE' || exp.currency !== currency) continue;
      const payer = ensureMember(exp.paidBy);
      payer.paidMinor += Number(exp.amountMinor || 0);

      for (const p of exp.participants || []) {
        const participant = ensureMember(p.userId);
        participant.shareMinor += Number(p.shareMinor || 0);
      }
    }

    for (const stl of settlements) {
      if (stl.status !== 'RECORDED' || stl.currency !== currency) continue;
      const sender = ensureMember(stl.fromUserId);
      const receiver = ensureMember(stl.toUserId);
      const amt = Number(stl.amountMinor || 0);
      sender.settledSentMinor += amt;
      receiver.settledReceivedMinor += amt;
    }

    const creditors = [];
    const debtors = [];
    const members = [];

    for (const entry of ledger.values()) {
      entry.netBalanceMinor =
        entry.paidMinor - entry.shareMinor + (entry.settledSentMinor - entry.settledReceivedMinor);

      const formatted = {
        userId: entry.userId,
        currency,
        paidMinor: entry.paidMinor,
        paid: fromMinorUnits(entry.paidMinor, currency),
        shareMinor: entry.shareMinor,
        share: fromMinorUnits(entry.shareMinor, currency),
        settledSentMinor: entry.settledSentMinor,
        settledSent: fromMinorUnits(entry.settledSentMinor, currency),
        settledReceivedMinor: entry.settledReceivedMinor,
        settledReceived: fromMinorUnits(entry.settledReceivedMinor, currency),
        netBalanceMinor: entry.netBalanceMinor,
        netBalance: fromMinorUnits(entry.netBalanceMinor, currency),
      };
      members.push(formatted);

      if (entry.netBalanceMinor > 0) {
        creditors.push({ userId: entry.userId, remaining: entry.netBalanceMinor });
      } else if (entry.netBalanceMinor < 0) {
        debtors.push({ userId: entry.userId, remaining: Math.abs(entry.netBalanceMinor) });
      }
    }

    creditors.sort((a, b) => b.remaining - a.remaining || a.userId.localeCompare(b.userId));
    debtors.sort((a, b) => b.remaining - a.remaining || a.userId.localeCompare(b.userId));

    const suggestedSettlements = [];
    let i = 0;
    let j = 0;
    while (i < debtors.length && j < creditors.length) {
      const transfer = Math.min(debtors[i].remaining, creditors[j].remaining);
      if (transfer > 0) {
        suggestedSettlements.push({
          fromUserId: debtors[i].userId,
          toUserId: creditors[j].userId,
          amountMinor: transfer,
          amount: fromMinorUnits(transfer, currency),
          currency,
        });
      }
      debtors[i].remaining -= transfer;
      creditors[j].remaining -= transfer;
      if (debtors[i].remaining === 0) i += 1;
      if (creditors[j].remaining === 0) j += 1;
    }

    byCurrency.push({
      currency,
      members,
      suggestedSettlements,
    });
  }

  return byCurrency;
}
