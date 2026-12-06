import { describe, expect, it } from 'vitest';
import {
  calculateExpenseShares,
  computeBalancesAndSettlements,
  fromMinorUnits,
  toMinorUnits,
} from '../../src/modules/expenses/expense.math.js';

describe('Phase 5 Expense Math & Split Utilities', () => {
  it('converts minor units accurately for 2-decimal and 0-decimal (JPY) currencies', () => {
    expect(toMinorUnits(12.34, 'USD')).toBe(1234);
    expect(fromMinorUnits(1234, 'USD')).toBe(12.34);
    expect(toMinorUnits(1200, 'JPY')).toBe(1200);
    expect(fromMinorUnits(1200, 'JPY')).toBe(1200);
  });

  it('distributes indivisible EQUAL split minor units deterministically without losing money', () => {
    const shares = calculateExpenseShares({
      amountMinor: 1000,
      currency: 'USD',
      splitType: 'EQUAL',
      participants: [{ userId: 'u1' }, { userId: 'u2' }, { userId: 'u3' }],
    });
    expect(shares.map((s) => s.shareMinor)).toEqual([334, 333, 333]);
    expect(shares.reduce((sum, s) => sum + s.shareMinor, 0)).toBe(1000);
  });

  it('enforces EXACT split sum and rejects mismatches or duplicate participants', () => {
    const valid = calculateExpenseShares({
      amountMinor: 5000,
      currency: 'INR',
      splitType: 'EXACT',
      participants: [
        { userId: 'u1', amount: 30 },
        { userId: 'u2', amount: 20 },
      ],
    });
    expect(valid.map((s) => s.shareMinor)).toEqual([3000, 2000]);

    expect(() =>
      calculateExpenseShares({
        amountMinor: 5000,
        currency: 'INR',
        splitType: 'EXACT',
        participants: [
          { userId: 'u1', amount: 25 },
          { userId: 'u2', amount: 20 },
        ],
      })
    ).toThrow(/must equal the total expense/i);

    expect(() =>
      calculateExpenseShares({
        amountMinor: 1000,
        currency: 'USD',
        splitType: 'EQUAL',
        participants: [{ userId: 'u1' }, { userId: 'u1' }],
      })
    ).toThrow(/Duplicate participant/i);
  });

  it('calculates PERCENTAGE splits totaling 100% and rejects invalid totals', () => {
    const shares = calculateExpenseShares({
      amountMinor: 1001,
      currency: 'USD',
      splitType: 'PERCENTAGE',
      participants: [
        { userId: 'u1', percentage: 33.33 },
        { userId: 'u2', percentage: 33.33 },
        { userId: 'u3', percentage: 33.34 },
      ],
    });
    expect(shares.reduce((sum, s) => sum + s.shareMinor, 0)).toBe(1001);

    expect(() =>
      calculateExpenseShares({
        amountMinor: 1000,
        currency: 'USD',
        splitType: 'PERCENTAGE',
        participants: [
          { userId: 'u1', percentage: 50 },
          { userId: 'u2', percentage: 40 },
        ],
      })
    ).toThrow(/must total 100%/i);
  });

  it('simplifies multi-member debts per currency without cross-currency conversion', () => {
    const result = computeBalancesAndSettlements({
      memberIds: ['A', 'B', 'C'],
      expenses: [
        {
          status: 'ACTIVE',
          currency: 'INR',
          paidBy: 'B',
          amountMinor: 50000,
          participants: [{ userId: 'A', shareMinor: 50000 }],
        },
        {
          status: 'ACTIVE',
          currency: 'INR',
          paidBy: 'C',
          amountMinor: 30000,
          participants: [{ userId: 'B', shareMinor: 30000 }],
        },
        {
          status: 'ACTIVE',
          currency: 'USD',
          paidBy: 'A',
          amountMinor: 2000,
          participants: [
            { userId: 'A', shareMinor: 1000 },
            { userId: 'B', shareMinor: 1000 },
          ],
        },
        {
          status: 'VOIDED',
          currency: 'INR',
          paidBy: 'A',
          amountMinor: 99900,
          participants: [{ userId: 'B', shareMinor: 99900 }],
        },
      ],
      settlements: [],
    });

    expect(result).toHaveLength(2);
    const inr = result.find((r) => r.currency === 'INR');
    expect(inr.suggestedSettlements).toEqual([
      { fromUserId: 'A', toUserId: 'C', amountMinor: 30000, amount: 300, currency: 'INR' },
      { fromUserId: 'A', toUserId: 'B', amountMinor: 20000, amount: 200, currency: 'INR' },
    ]);

    const usd = result.find((r) => r.currency === 'USD');
    expect(usd.suggestedSettlements).toEqual([
      { fromUserId: 'B', toUserId: 'A', amountMinor: 1000, amount: 10, currency: 'USD' },
    ]);
  });
});
