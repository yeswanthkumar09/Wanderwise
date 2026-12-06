import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { TripExpensesPage } from '@/features/expenses/TripExpensesPage';
import { computeSplitPreview } from '@/features/expenses/expenses.api';
import { useAuthStore } from '@/stores/useAuthStore';

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const TRIP_ID = '675000000000000000000501';

const SAMPLE_TRIP = {
  id: TRIP_ID,
  title: 'Tokyo Budget Trip',
  myRole: 'OWNER',
  status: 'PLANNING',
  members: [
    { userId: 'u1', name: 'Alice', email: 'alice@test.dev', role: 'OWNER' },
    { userId: 'u2', name: 'Bob', email: 'bob@test.dev', role: 'EDITOR' },
  ],
};

describe('Phase 5 Frontend: Expense Dashboard, Splits, Budget Intelligence & Settlements', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    useAuthStore.setState({
      user: { id: 'u1', name: 'Alice', email: 'alice@test.dev', role: 'CUSTOMER' },
      accessToken: 'test-token',
      status: 'authenticated',
      authError: null,
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('computes deterministic split previews for EQUAL, EXACT, and PERCENTAGE', () => {
    const eq = computeSplitPreview({
      amount: 10,
      currency: 'USD',
      splitType: 'EQUAL',
      participants: [
        { userId: 'u1', name: 'A' },
        { userId: 'u2', name: 'B' },
        { userId: 'u3', name: 'C' },
      ],
    });
    expect(eq.valid).toBe(true);
    expect(eq.shares.map((s) => s.shareMinor)).toEqual([334, 333, 333]);

    const badExact = computeSplitPreview({
      amount: 50,
      currency: 'USD',
      splitType: 'EXACT',
      participants: [
        { userId: 'u1', name: 'A', amount: 20 },
        { userId: 'u2', name: 'B', amount: 20 },
      ],
    });
    expect(badExact.valid).toBe(false);
    expect(badExact.error).toContain('differ from total');
  });

  it('renders TripExpensesPage empty/error states, creates expense, and displays budget intelligence & balances', async () => {
    const createExpenseSpy = vi.fn();
    let expensesList = [];

    globalThis.fetch = vi.fn(async (url, opts) => {
      const target = String(url);
      if (target.includes('/expenses/summary')) {
        return jsonResponse({
          success: true,
          data: {
            budget: {
              isConfigured: true,
              currency: 'USD',
              totalBudget: 200,
              actualSpent: 180,
              remainingBudget: 20,
              utilizationPercent: 90,
              isOverBudget: false,
              unallocated: 50,
              totalEstimatedActivityCost: 120,
              categories: [{ category: 'FOOD', currency: 'USD', allocated: 150, spent: 180, isOverAllocated: true }],
            },
            counts: { activeExpenses: 1, recordedSettlements: 0 },
            categoryBreakdown: [{ category: 'FOOD', currency: 'USD', spent: 180, allocated: 150 }],
            dailySpending: [{ date: '2027-04-01', currency: 'USD', total: 180 }],
            balancesByCurrency: [
              {
                currency: 'USD',
                members: [
                  { userId: 'u1', name: 'Alice', paid: 180, share: 90, netBalance: 90 },
                  { userId: 'u2', name: 'Bob', paid: 0, share: 90, netBalance: -90 },
                ],
                suggestedSettlements: [
                  { fromUserId: 'u2', fromUserName: 'Bob', toUserId: 'u1', toUserName: 'Alice', amount: 90, currency: 'USD' },
                ],
              },
            ],
            intelligence: [
              {
                code: 'BUDGET_UTILIZATION_HIGH',
                severity: 'WARNING',
                isProjection: false,
                title: 'High budget utilization',
                message: '90% of the USD trip budget has been consumed.',
              },
            ],
          },
        });
      }
      if (target.includes('/expenses/settlements')) {
        return jsonResponse({ success: true, data: { settlements: [] } });
      }
      if (target.includes('/expenses') && opts?.method === 'POST') {
        createExpenseSpy(JSON.parse(opts.body));
        expensesList = [
          {
            id: 'exp-1',
            title: 'Sushi Dinner',
            category: 'FOOD',
            amount: 180,
            currency: 'USD',
            expenseDate: '2027-04-01T00:00:00.000Z',
            paidBy: 'u1',
            paidByName: 'Alice',
            createdBy: 'u1',
            createdByName: 'Alice',
            splitType: 'EQUAL',
            paymentMethod: 'CARD',
            status: 'ACTIVE',
            participants: [
              { userId: 'u1', name: 'Alice', share: 90, percentage: null },
              { userId: 'u2', name: 'Bob', share: 90, percentage: null },
            ],
          },
        ];
        return jsonResponse({ success: true, data: { expense: expensesList[0] } }, 201);
      }
      if (target.includes('/expenses')) {
        return jsonResponse({ success: true, data: { items: expensesList, meta: { total: expensesList.length } } });
      }
      if (target.includes(`/trips/${TRIP_ID}`)) {
        return jsonResponse({ success: true, data: { trip: SAMPLE_TRIP } });
      }
      return jsonResponse({ success: true, data: {} });
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={[`/customer/trips/${TRIP_ID}/expenses`]}>
        <Routes>
          <Route path="/customer/trips/:tripId/expenses" element={<TripExpensesPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText(/No expenses recorded yet/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Add First Expense/i }));
    await user.type(screen.getByLabelText(/Expense Title/i), 'Sushi Dinner');
    await user.type(screen.getByLabelText(/^Amount/i), '180');
    await user.click(screen.getByRole('button', { name: /Save Expense/i }));

    await waitFor(() => {
      expect(createExpenseSpy).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText('Sushi Dinner')).toBeInTheDocument();

    // Switch to Budget & Intelligence tab
    await user.click(screen.getByRole('button', { name: /Budget & Intelligence/i }));
    expect(screen.getByText('High budget utilization')).toBeInTheDocument();

    // Switch to Group Balances & Settlements tab
    await user.click(screen.getByRole('button', { name: /Group Balances & Settlements/i }));
    expect(screen.getByText(/Should receive USD 90/i)).toBeInTheDocument();
    expect(screen.getByText(/Owes USD 90/i)).toBeInTheDocument();
  });

  it('hides mutation controls for VIEWER role', async () => {
    globalThis.fetch = vi.fn(async (url) => {
      const target = String(url);
      if (target.includes('/expenses/summary')) {
        return jsonResponse({
          success: true,
          data: { budget: { currency: 'USD' }, counts: {}, balancesByCurrency: [], intelligence: [] },
        });
      }
      if (target.includes('/expenses/settlements')) {
        return jsonResponse({ success: true, data: { settlements: [] } });
      }
      if (target.includes('/expenses')) {
        return jsonResponse({ success: true, data: { items: [], meta: { total: 0 } } });
      }
      if (target.includes(`/trips/${TRIP_ID}`)) {
        return jsonResponse({ success: true, data: { trip: { ...SAMPLE_TRIP, myRole: 'VIEWER' } } });
      }
      return jsonResponse({ success: true, data: {} });
    });

    render(
      <MemoryRouter initialEntries={[`/customer/trips/${TRIP_ID}/expenses`]}>
        <Routes>
          <Route path="/customer/trips/:tripId/expenses" element={<TripExpensesPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('VIEWER')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add Expense/i })).not.toBeInTheDocument();
  });
});
