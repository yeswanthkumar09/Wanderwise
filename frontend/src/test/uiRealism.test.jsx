import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CustomerDashboardPage } from '@/features/dashboard/CustomerDashboardPage';
import { DestinationCard } from '@/features/destinations/DestinationCard';
import { LandingPage } from '@/pages/foundation/LandingPage';
import { useAuthStore } from '@/stores/useAuthStore';

describe('UI Realism: Public Landing, Cold-Load Auth Guard & Customer Dashboard', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.cookie = 'ww_csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    useAuthStore.setState({
      user: null,
      accessToken: null,
      status: 'idle',
      authError: null,
    });
  });

  it('skips /auth/refresh on cold unauthenticated bootstrap when ww_csrf_token is absent', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const result = await useAuthStore.getState().bootstrapSession();
    expect(result).toBeNull();
    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('renders LandingPage with featured destinations and hero search without private API calls', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.fn(async (url) => {
      expect(String(url)).toContain('/destinations?sort=featured&limit=6');
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            items: [
              {
                id: 'd1',
                name: 'Kyoto Cultural Basin',
                slug: 'kyoto-cultural-basin',
                shortDescription: 'Historic temples and seasonal gardens.',
                country: 'Japan',
                destinationType: 'CULTURAL_SITE',
                categories: ['CULTURE', 'HERITAGE'],
                featured: true,
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    globalThis.fetch = fetchSpy;

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/discover" element={<div>Discover Route Reached</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByRole('link', { name: 'Kyoto Cultural Basin' })).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    await user.type(screen.getByLabelText('Search destinations'), 'Kyoto');
    await user.click(screen.getByRole('button', { name: /Explore Places/i }));
    expect(await screen.findByText('Discover Route Reached')).toBeInTheDocument();
  });

  it('renders CustomerDashboardPage for first-time traveler without fabricated metrics', async () => {
    useAuthStore.setState({
      user: { id: 'u1', name: 'Aarav', email: 'aarav@example.com', role: 'CUSTOMER' },
      accessToken: 'tok_123',
      status: 'authenticated',
    });

    globalThis.fetch = vi.fn(async (url) => {
      const u = String(url);
      if (u.includes('/trips/invitations')) {
        return new Response(JSON.stringify({ success: true, data: { invitations: [] } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.includes('/trips')) {
        return new Response(JSON.stringify({ success: true, data: { items: [] } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.includes('/destinations/saved')) {
        return new Response(JSON.stringify({ success: true, data: { items: [] } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.includes('/recommendations/destinations')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              isColdStart: true,
              items: [
                {
                  destination: {
                    id: 'd2',
                    name: 'Manali Alpine Escape',
                    slug: 'manali-alpine',
                    shortDescription: 'Mountain valleys and trails.',
                    country: 'India',
                    destinationType: 'MOUNTAIN',
                    categories: ['ALPINE'],
                  },
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });

    render(
      <MemoryRouter>
        <CustomerDashboardPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Welcome back, Aarav')).toBeInTheDocument();
    expect(screen.getByText('Plan your first trip with confidence')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Manali Alpine Escape' })).toBeInTheDocument();
    expect(screen.queryByText(/Module Not Yet Wired/i)).not.toBeInTheDocument();
  });

  it('renders CustomerDashboardPage for traveler with upcoming and completed trips', async () => {
    useAuthStore.setState({
      user: { id: 'u1', name: 'Meera Patel', email: 'meera@example.com', role: 'CUSTOMER' },
      accessToken: 'tok_123',
      status: 'authenticated',
    });

    globalThis.fetch = vi.fn(async (url) => {
      const u = String(url);
      if (u.includes('/trips/invitations')) {
        return new Response(
          JSON.stringify({ success: true, data: { invitations: [{ id: 'inv1' }] } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('/trips')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              items: [
                {
                  id: 't1',
                  title: 'Autumn in Kyoto',
                  status: 'PLANNING',
                  startDate: '2027-10-10T00:00:00.000Z',
                  endDate: '2027-10-16T00:00:00.000Z',
                  travelerCount: 2,
                  destinations: ['d1'],
                  budget: { estimatedTotal: 2500, currency: 'USD' },
                },
                {
                  id: 't2',
                  title: 'Summer in Ladakh',
                  status: 'COMPLETED',
                  startDate: '2025-07-01T00:00:00.000Z',
                  endDate: '2025-07-07T00:00:00.000Z',
                  travelerCount: 3,
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(
      <MemoryRouter>
        <CustomerDashboardPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Welcome back, Meera')).toBeInTheDocument();
    expect(screen.getByText('Next Adventure')).toBeInTheDocument();
    expect(screen.getByText('Autumn in Kyoto')).toBeInTheDocument();
    expect(screen.getByText(/1 pending trip invitation/i)).toBeInTheDocument();
    expect(screen.getByText('Completed Journeys')).toBeInTheDocument();
    expect(screen.getByText('Summer in Ladakh')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText(/Budget: USD 2500/i)).toBeInTheDocument();
    });
  });

  it('falls back to category visual when DestinationCard cover image fails to load', () => {
    render(
      <MemoryRouter>
        <DestinationCard
          destination={{
            id: 'd-broken',
            name: 'Zermatt Alpine Ridge',
            slug: 'zermatt-alpine-ridge',
            shortDescription: 'High alpine trails.',
            country: 'Switzerland',
            destinationType: 'MOUNTAIN',
            categories: ['ALPINE'],
            coverImage: { url: 'https://example.invalid/broken.jpg', altText: 'Zermatt' },
          }}
        />
      </MemoryRouter>
    );

    const img = screen.getByRole('img', { name: 'Zermatt' });
    fireEvent.error(img);
    expect(screen.queryByRole('img', { name: 'Zermatt' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Zermatt Alpine Ridge').length).toBeGreaterThanOrEqual(2);
  });

  it('isolates /trips failure on CustomerDashboardPage while preserving recommendations', async () => {
    useAuthStore.setState({
      user: { id: 'u1', name: 'Aarav', email: 'aarav@example.com', role: 'CUSTOMER' },
      accessToken: 'tok_123',
      status: 'authenticated',
    });

    globalThis.fetch = vi.fn(async (url) => {
      const u = String(url);
      if (u.includes('/trips/invitations')) {
        return new Response(JSON.stringify({ success: true, data: { invitations: [] } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.includes('/trips')) {
        return new Response(
          JSON.stringify({ success: false, message: 'Trips service unavailable' }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('/destinations/saved')) {
        return new Response(JSON.stringify({ success: true, data: { items: [] } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.includes('/recommendations/destinations')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              isColdStart: true,
              items: [
                {
                  destination: {
                    id: 'd2',
                    name: 'Manali Alpine Escape',
                    slug: 'manali-alpine',
                    shortDescription: 'Mountain valleys and trails.',
                    country: 'India',
                    destinationType: 'MOUNTAIN',
                    categories: ['ALPINE'],
                  },
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });

    render(
      <MemoryRouter>
        <CustomerDashboardPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Unable to load your trips')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Manali Alpine Escape' })).toBeInTheDocument();
  });
});
