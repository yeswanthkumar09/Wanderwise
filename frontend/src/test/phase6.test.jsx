import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DiscoverPage } from '@/features/destinations/DiscoverPage';
import { TripRoutePlannerPage } from '@/features/routing/TripRoutePlannerPage';
import { useAuthStore } from '@/stores/useAuthStore';

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Phase 6 Frontend: Recommendations, Preferences, Route Optimization & Feasibility', () => {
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

  it('renders personalized & cold-start recommendations with reasons, preferences modal, and dismiss feedback', async () => {
    const feedbackSpy = vi.fn();
    const prefsSpy = vi.fn();

    globalThis.fetch = vi.fn(async (url, opts) => {
      const target = String(url);
      if (target.includes('/users/me/travel-preferences') && opts?.method === 'PUT') {
        prefsSpy(JSON.parse(opts.body));
        return jsonResponse({ success: true, data: { preferences: {} } });
      }
      if (target.includes('/users/me/travel-preferences')) {
        return jsonResponse({ success: true, data: { preferences: { preferredCategories: ['CULTURE'] } } });
      }
      if (target.includes('/recommendations/feedback') && opts?.method === 'POST') {
        feedbackSpy(JSON.parse(opts.body));
        return jsonResponse({ success: true, data: { feedback: {} } }, 201);
      }
      if (target.includes('/recommendations/destinations')) {
        return jsonResponse({
          success: true,
          data: {
            isColdStart: false,
            mode: 'PERSONALIZED',
            providerSource: 'python_intelligence',
            algorithm: 'weighted_content_scoring_v1',
            items: [
              {
                destination: { id: 'd1', name: 'Kyoto', slug: 'kyoto', country: 'Japan' },
                score: 0.85,
                reasons: ['Matches your preferred categories: CULTURE.'],
              },
            ],
          },
        });
      }
      if (target.includes('/destinations')) {
        return jsonResponse({
          success: true,
          data: { items: [], facets: { countries: [] } },
          meta: { page: 1, limit: 9, total: 0, totalPages: 1 },
        });
      }
      return jsonResponse({ success: true, data: {} });
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <DiscoverPage insideWorkspace />
      </MemoryRouter>
    );

    expect(await screen.findByText('Recommended for You')).toBeInTheDocument();
    expect(screen.getByText('Matches your preferred categories: CULTURE.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Travel Preferences/i }));
    await user.click(screen.getByRole('button', { name: /Save Preferences/i }));
    await waitFor(() => expect(prefsSpy).toHaveBeenCalledTimes(1));

    await user.click(screen.getByRole('button', { name: /Dismiss/i }));
    await waitFor(() =>
      expect(feedbackSpy).toHaveBeenCalledWith({
        destinationId: 'd1',
        action: 'DISMISSED',
        source: 'DISCOVERY',
      })
    );
  });

  it('renders TripRoutePlannerPage with feasibility observations, trip recommendations, and optimization reject/confirm', async () => {
    const tripId = '675000000000000000000601';

    globalThis.fetch = vi.fn(async (url) => {
      const target = String(url);
      if (target.includes('/itinerary')) {
        return jsonResponse({
          success: true,
          data: {
            days: [
              {
                id: 'day-1',
                activities: [
                  { id: 'a1', title: 'Stop A', coordinates: { lat: 35.0, lng: 135.0 } },
                  { id: 'a2', title: 'Stop B', coordinates: { lat: 35.2, lng: 135.2 } },
                ],
              },
            ],
          },
        });
      }
      if (target.includes('/feasibility')) {
        return jsonResponse({
          success: true,
          data: {
            isFeasible: true,
            observations: [
              {
                ruleId: 'MISSING_COORDINATES',
                severity: 'INFO',
                explanation: '1 activity lacks coordinates.',
                recommendedAction: 'Add coordinates.',
              },
            ],
          },
        });
      }
      if (target.includes('/recommendations')) {
        return jsonResponse({
          success: true,
          data: {
            providerSource: 'express_fallback',
            algorithm: 'weighted_content_scoring_v1',
            items: [
              {
                destination: { id: 'd2', name: 'Nara', slug: 'nara', country: 'Japan', categories: ['HERITAGE'] },
                score: 0.72,
                reasons: ['Located near Kyoto.'],
              },
            ],
          },
        });
      }
      if (target.includes('/routing/calculate')) {
        return jsonResponse({
          success: true,
          data: {
            route: {
              available: true,
              provider: 'mock_routing_adapter',
              attribution: 'Mock Routing Adapter',
              distanceKm: 28.5,
              durationMinutes: 31,
              travelMode: 'DRIVING',
              isStraightLineApproximation: true,
              retrievedAt: new Date().toISOString(),
              cached: false,
            },
          },
        });
      }
      if (target.includes('/route/optimize')) {
        return jsonResponse({
          success: true,
          data: {
            requiresConfirmation: true,
            optimization: { explanation: 'Heuristic 2-opt preview.' },
            proposedStops: [
              { id: 'a1', label: 'Stop A', lat: 35.0, lng: 135.0 },
              { id: 'a2', label: 'Stop B', lat: 35.2, lng: 135.2 },
            ],
            routePreview: {
              available: true,
              provider: 'mock_routing_adapter',
              distanceKm: 28.5,
              durationMinutes: 31,
              travelMode: 'DRIVING',
              retrievedAt: new Date().toISOString(),
            },
          },
        });
      }
      if (target.includes(`/trips/${tripId}`)) {
        return jsonResponse({ success: true, data: { trip: { id: tripId, title: 'Kansai Trip' } } });
      }
      return jsonResponse({ success: true, data: {} });
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={[`/customer/trips/${tripId}/route-planner`]}>
        <Routes>
          <Route path="/customer/trips/:tripId/route-planner" element={<TripRoutePlannerPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('1 activity lacks coordinates.')).toBeInTheDocument();
    expect(screen.getByText('Nara')).toBeInTheDocument();
    expect(screen.getByText('Distance: 28.5 km')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Preview Route Optimization/i }));
    expect(await screen.findByText('Proposed Route Order')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Reject/i }));
    expect(screen.getByText(/Optimization rejected/i)).toBeInTheDocument();
  });
});
