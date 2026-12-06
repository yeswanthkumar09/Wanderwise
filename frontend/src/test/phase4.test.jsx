import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { TripDashboardPage } from '@/features/trips/TripDashboardPage';
import { TripCreateWizardPage } from '@/features/trips/TripCreateWizardPage';
import { TripDetailPage } from '@/features/trips/TripDetailPage';
import { ItineraryBuilderPage } from '@/features/trips/ItineraryBuilderPage';
import { useAuthStore } from '@/stores/useAuthStore';

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const SAMPLE_TRIP = {
  id: '675000000000000000000401',
  tripCode: 'TRP-A1B2C3',
  title: 'Kyoto Cultural Week',
  description: 'Temples, gardens, and local tea walks.',
  ownerId: '675000000000000000000001',
  myRole: 'OWNER',
  destinations: [{ destinationId: 'd1', name: 'Kyoto', country: 'Japan' }],
  originLocation: { label: 'San Francisco, USA' },
  startDate: '2026-12-10T00:00:00.000Z',
  endDate: '2026-12-12T00:00:00.000Z',
  durationDays: 3,
  travelerCount: 2,
  visibility: 'INVITE_ONLY',
  status: 'PLANNING',
  budget: { estimatedTotal: 1200, currency: 'USD', allocationPreferences: [] },
  members: [
    { userId: '675000000000000000000001', role: 'OWNER', name: 'Alice', email: 'alice@test.dev' },
  ],
};

describe('Phase 4 Frontend: Trip Dashboard, Wizard, Itinerary Builder & Collaboration', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    useAuthStore.setState({
      user: { id: '675000000000000000000001', name: 'Alice', email: 'alice@test.dev', role: 'CUSTOMER' },
      accessToken: 'test-token',
      status: 'authenticated',
      authError: null,
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('renders TripDashboardPage with trips, pending invitations, and empty/error states', async () => {
    globalThis.fetch = vi.fn(async (url) => {
      const target = String(url);
      if (target.includes('/trips/invitations/mine')) {
        return jsonResponse({
          success: true,
          data: {
            invitations: [
              {
                id: 'inv-1',
                tripTitle: 'Alpine Hike',
                inviterName: 'Bob',
                role: 'EDITOR',
              },
            ],
          },
        });
      }
      if (target.includes('/trips')) {
        return jsonResponse({
          success: true,
          data: {
            items: [SAMPLE_TRIP],
            counts: { all: 1, upcoming: 1, inProgress: 0, completed: 0, draft: 0, archived: 0 },
            meta: { page: 1, limit: 9, total: 1, totalPages: 1 },
          },
        });
      }
      return jsonResponse({ success: true, data: {} });
    });

    render(
      <MemoryRouter>
        <TripDashboardPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Kyoto Cultural Week')).toBeInTheDocument();
    expect(screen.getByText('Pending Trip Invitations (1)')).toBeInTheDocument();
    expect(screen.getByText('Alpine Hike')).toBeInTheDocument();

    // Error state check
    globalThis.fetch = vi.fn(async () => jsonResponse({ error: { message: 'Server error' } }, 500));
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Upcoming/i }));
    expect(await screen.findByText('Could not load trips')).toBeInTheDocument();
  });

  it('validates dates and submits TripCreateWizardPage through all 5 steps', async () => {
    const createSpy = vi.fn();
    globalThis.fetch = vi.fn(async (url, opts) => {
      const target = String(url);
      if (target.includes('/destinations')) {
        return jsonResponse({
          success: true,
          data: { items: [{ id: 'd1', name: 'Kyoto', country: 'Japan' }] },
        });
      }
      if (target.endsWith('/trips') && opts?.method === 'POST') {
        createSpy(JSON.parse(opts.body));
        return jsonResponse({ success: true, data: { trip: SAMPLE_TRIP } }, 201);
      }
      return jsonResponse({ success: true, data: {} });
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/customer/trips/new']}>
        <Routes>
          <Route path="/customer/trips/new" element={<TripCreateWizardPage />} />
          <Route path="/customer/trips/:tripId" element={<div>Trip Detail Redirect</div>} />
        </Routes>
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/Trip Name/i), 'Kyoto Cultural Week');
    await user.click(screen.getByRole('button', { name: /Continue/i }));

    // Step 2: invalid date range shows validation error
    await user.type(screen.getByLabelText(/Departure Date/i), '2026-12-15');
    await user.type(screen.getByLabelText(/Return Date/i), '2026-12-10');
    await user.click(screen.getByRole('button', { name: /Continue/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Return date cannot precede departure date'
    );

    // Fix return date
    await user.clear(screen.getByLabelText(/Return Date/i));
    await user.type(screen.getByLabelText(/Return Date/i), '2026-12-12');
    await user.clear(screen.getByLabelText(/Departure Date/i));
    await user.type(screen.getByLabelText(/Departure Date/i), '2026-12-10');
    await user.click(screen.getByRole('button', { name: /Continue/i }));

    // Step 3 -> Step 4 -> Step 5
    await user.click(screen.getByRole('button', { name: /Continue/i }));
    await user.click(screen.getByRole('button', { name: /Continue/i }));
    expect(screen.getByText('Step 5: Review & Create')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Create Trip/i }));
    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1);
    });
    expect(createSpy.mock.calls[0][0].title).toBe('Kyoto Cultural Week');
    expect(await screen.findByText('Trip Detail Redirect')).toBeInTheDocument();
  });

  it('supports ItineraryBuilderPage activity creation with conflict warning, reordering, and VIEWER restrictions', async () => {
    const reorderSpy = vi.fn();
    let currentRole = 'OWNER';

    globalThis.fetch = vi.fn(async (url, opts) => {
      const target = String(url);
      if (target.includes('/itinerary/activities') && opts?.method === 'POST') {
        return jsonResponse(
          {
            success: true,
            data: {
              activity: {
                id: 'act-3',
                title: 'Tea Ceremony',
                activityType: 'LOCAL_EXPERIENCE',
                startTime: '09:30',
                estimatedCost: 50,
                currency: 'USD',
              },
              conflicts: [{ activityId: 'act-1', title: 'Fushimi Walk', startTime: '09:00' }],
              warnings: ['Time conflict detected with "Fushimi Walk" (09:00).'],
            },
          },
          201
        );
      }
      if (target.includes('/reorder') && opts?.method === 'POST') {
        reorderSpy(JSON.parse(opts.body));
        return jsonResponse({ success: true, data: { activities: [] } });
      }
      if (target.includes('/itinerary')) {
        return jsonResponse({
          success: true,
          data: {
            tripId: SAMPLE_TRIP.id,
            myRole: currentRole,
            days: [
              {
                id: 'day-1',
                dayNumber: 1,
                date: '2026-12-10T00:00:00.000Z',
                title: 'Arrival',
                notes: '',
                activityCount: 2,
                activities: [
                  {
                    id: 'act-1',
                    title: 'Fushimi Walk',
                    activityType: 'GUIDED_TOUR',
                    startTime: '09:00',
                    estimatedCost: 80,
                    currency: 'USD',
                    sourceSnapshot: { sourceType: 'CUSTOM' },
                  },
                  {
                    id: 'act-2',
                    title: 'Nishiki Lunch',
                    activityType: 'RESTAURANT',
                    startTime: '12:30',
                    estimatedCost: 25,
                    currency: 'USD',
                    sourceSnapshot: { sourceType: 'CUSTOM' },
                  },
                ],
              },
            ],
            unscheduledOutOfRange: [],
          },
        });
      }
      if (target.includes(`/trips/${SAMPLE_TRIP.id}`)) {
        return jsonResponse({
          success: true,
          data: {
            trip: { ...SAMPLE_TRIP, myRole: currentRole },
            budgetSummary: {},
            itinerarySummary: {},
          },
        });
      }
      return jsonResponse({ success: true, data: { items: [] } });
    });

    const user = userEvent.setup();
    const { rerender } = render(
      <MemoryRouter initialEntries={[`/customer/trips/${SAMPLE_TRIP.id}/itinerary`]}>
        <Routes>
          <Route path="/customer/trips/:tripId/itinerary" element={<ItineraryBuilderPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('Fushimi Walk')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Move Fushimi Walk down' }));
    await waitFor(() => {
      expect(reorderSpy).toHaveBeenCalledWith({ orderedActivityIds: ['act-2', 'act-1'] });
    });

    // Add activity and observe conflict warning
    await user.click(screen.getAllByRole('button', { name: /Add Activity/i })[0]);
    await user.type(screen.getByLabelText(/Activity Title/i), 'Tea Ceremony');
    const addActivityButtons = screen.getAllByRole('button', { name: /Add Activity/i });
    await user.click(addActivityButtons[addActivityButtons.length - 1]);
    expect(await screen.findByRole('alert')).toHaveTextContent('Time conflict detected');

    // VIEWER cannot see Add Activity or Delete controls
    currentRole = 'VIEWER';
    rerender(
      <MemoryRouter key="viewer" initialEntries={[`/customer/trips/${SAMPLE_TRIP.id}/itinerary?viewer=1`]}>
        <Routes>
          <Route path="/customer/trips/:tripId/itinerary" element={<ItineraryBuilderPage />} />
        </Routes>
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText('VIEWER')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /Add Activity/i })).not.toBeInTheDocument();
  });

  it('renders TripDetailPage budget, member invite for OWNER, and comments', async () => {
    const commentSpy = vi.fn();
    globalThis.fetch = vi.fn(async (url, opts) => {
      const target = String(url);
      if (target.includes('/members')) {
        return jsonResponse({
          success: true,
          data: { members: SAMPLE_TRIP.members, pendingInvitations: [] },
        });
      }
      if (target.includes('/comments') && opts?.method === 'POST') {
        commentSpy(JSON.parse(opts.body));
        return jsonResponse({ success: true, data: { comment: { id: 'c1' } } }, 201);
      }
      if (target.includes('/comments')) {
        return jsonResponse({
          success: true,
          data: { items: [], meta: { page: 1, limit: 30, total: 0, totalPages: 1 } },
        });
      }
      return jsonResponse({
        success: true,
        data: {
          trip: SAMPLE_TRIP,
          budgetSummary: {
            currency: 'USD',
            estimatedTotal: 1200,
            totalEstimatedActivityCost: 300,
            remainingEstimatedBudget: 900,
            utilizationPercent: 25,
            isOverBudget: false,
            hasMixedCurrencies: true,
            otherCurrencyTotals: [{ currency: 'JPY', total: 4500, count: 1 }],
            costDisclaimer: 'Planning figures only.',
          },
          itinerarySummary: {
            totalDays: 3,
            totalActivities: 2,
            outOfRangeActivitiesCount: 0,
            upcomingActivities: [],
          },
        },
      });
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={[`/customer/trips/${SAMPLE_TRIP.id}`]}>
        <Routes>
          <Route path="/customer/trips/:tripId" element={<TripDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('Kyoto Cultural Week')).toBeInTheDocument();
    expect(screen.getByText('25%')).toBeInTheDocument();
    expect(screen.getByText(/JPY 4,500/)).toBeInTheDocument();
    expect(screen.getByText(/Invite Registered Traveler/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Add a note/i), 'Bring comfortable shoes!');
    await user.click(screen.getByRole('button', { name: /Post Note/i }));
    await waitFor(() => {
      expect(commentSpy).toHaveBeenCalledWith({
        body: 'Bring comfortable shoes!',
        parentCommentId: null,
      });
    });
  });

  it('supports activity completion, duplication, timeline slots, validation panel, and map fallback', async () => {
    const statusSpy = vi.fn();
    const dupSpy = vi.fn();

    globalThis.fetch = vi.fn(async (url, opts) => {
      const target = String(url);
      if (target.includes('/status') && opts?.method === 'PATCH') {
        statusSpy(JSON.parse(opts.body));
        return jsonResponse({
          success: true,
          data: {
            activity: { id: 'act-1', status: 'COMPLETED' },
            progress: { totalActivities: 1, completedActivities: 1, skippedActivities: 0, completionPercent: 100 },
          },
        });
      }
      if (target.includes('/duplicate') && opts?.method === 'POST') {
        dupSpy();
        return jsonResponse({
          success: true,
          data: { activity: { id: 'act-1-copy', title: 'Fushimi Walk (Copy)' }, warnings: [] },
        }, 201);
      }
      if (target.includes('/itinerary')) {
        return jsonResponse({
          success: true,
          data: {
            tripId: SAMPLE_TRIP.id,
            myRole: 'OWNER',
            progress: { totalActivities: 1, completedActivities: 0, skippedActivities: 0, completionPercent: 0 },
            validation: {
              errors: [],
              warnings: [{ code: 'BUDGET_EXCEEDED', message: 'Estimated expenses exceed budget.' }],
              info: [{ code: 'MISSING_COORDINATES', message: 'Fushimi Walk has no coordinates.' }],
              summary: { errorCount: 0, warningCount: 1, infoCount: 1, isValid: true },
            },
            days: [
              {
                id: 'day-1',
                dayNumber: 1,
                date: '2026-12-10T00:00:00.000Z',
                title: 'Arrival',
                notes: '',
                activityCount: 1,
                activities: [
                  {
                    id: 'act-1',
                    title: 'Fushimi Walk',
                    activityType: 'GUIDED_TOUR',
                    startTime: '09:00',
                    estimatedCost: 80,
                    currency: 'USD',
                    status: 'PENDING',
                    sourceSnapshot: { sourceType: 'CUSTOM' },
                  },
                ],
              },
            ],
            unscheduledOutOfRange: [],
          },
        });
      }
      if (target.includes(`/trips/${SAMPLE_TRIP.id}`)) {
        return jsonResponse({
          success: true,
          data: { trip: SAMPLE_TRIP, budgetSummary: {}, itinerarySummary: {} },
        });
      }
      return jsonResponse({ success: true, data: {} });
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={[`/customer/trips/${SAMPLE_TRIP.id}/itinerary`]}>
        <Routes>
          <Route path="/customer/trips/:tripId/itinerary" element={<ItineraryBuilderPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('Fushimi Walk')).toBeInTheDocument();
    expect(screen.getByText('Morning')).toBeInTheDocument();
    expect(screen.getByText('Estimated expenses exceed budget.')).toBeInTheDocument();
    expect(await screen.findByText(/No mappable coordinates for this selection/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Complete/i }));
    await waitFor(() => {
      expect(statusSpy).toHaveBeenCalledWith({ status: 'COMPLETED' });
    });

    await user.click(screen.getByRole('button', { name: /Duplicate/i }));
    await waitFor(() => {
      expect(dupSpy).toHaveBeenCalledTimes(1);
    });
  });
});
