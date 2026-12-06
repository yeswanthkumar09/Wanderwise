import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DiscoverPage } from '@/features/destinations/DiscoverPage';
import { DestinationDetailPage } from '@/features/destinations/DestinationDetailPage';
import { DestinationMap } from '@/features/destinations/DestinationMap';
import { SavedDestinationsPage } from '@/features/saved-destinations/SavedDestinationsPage';
import { AdminDestinationsPage } from '@/features/admin/destinations/AdminDestinationsPage';
import { AdminSellerVerificationPage } from '@/features/admin/sellers/AdminSellerVerificationPage';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { useAuthStore } from '@/stores/useAuthStore';
import { useThemeStore } from '@/stores/useThemeStore';

const SAMPLE_DESTINATION = {
  id: '675000000000000000000001',
  name: 'Kyoto Cultural Basin',
  slug: 'kyoto-cultural-basin',
  shortDescription: 'Historic temples, cedar trails, and walkable seasonal districts.',
  detailedDescription:
    'Kyoto offers preserved shrines, walkable districts, and convenient regional rail access across Kansai.',
  country: 'Japan',
  stateProvince: 'Kyoto Prefecture',
  cityLocality: 'Kyoto',
  destinationType: 'CULTURAL_SITE',
  categories: ['CULTURE', 'HERITAGE'],
  bestTimeToVisit: ['SPRING', 'AUTUMN'],
  languages: ['Japanese'],
  timeZone: 'Asia/Tokyo',
  latitude: 35.0116,
  longitude: 135.7681,
  indicativeBudget: { minPerDay: 90, maxPerDay: 220, currency: 'USD', isEstimate: true },
  typicalDurationDays: { min: 3, max: 5 },
  knownAttractions: [{ name: 'Fushimi Inari', summary: 'Mountain shrine trail', category: 'HERITAGE' }],
  travelTips: ['Arrive early for hillside shrines.'],
  provenance: { classification: 'ADMIN_ENTERED', sourceName: 'Editorial Desk' },
};

describe('Phase 2 Frontend: Discovery, Details, Map, Saved & Admin Governance', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    useAuthStore.setState({
      user: null,
      accessToken: null,
      status: 'unauthenticated',
      authError: null,
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('loads destinations, supports search & filtering, and handles empty and error states', async () => {
    const user = userEvent.setup();
    let failFirst = true;

    globalThis.fetch = vi.fn(async (url) => {
      const urlStr = String(url);
      if (failFirst) {
        failFirst = false;
        return new Response(
          JSON.stringify({ success: false, error: { message: 'Temporary DB timeout' } }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (urlStr.includes('q=UnknownPlace')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: { items: [], facets: { countries: ['Japan'] } },
            meta: { page: 1, limit: 9, total: 0, totalPages: 1 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: { items: [SAMPLE_DESTINATION], facets: { countries: ['Japan'] } },
          meta: { page: 1, limit: 9, total: 1, totalPages: 1 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    render(
      <MemoryRouter initialEntries={['/discover']}>
        <DiscoverPage />
      </MemoryRouter>
    );

    // Error state first, then retry loads destination
    await waitFor(() => {
      expect(screen.getByText('Unable to load destinations')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => {
      expect(
        screen.getByRole('link', { name: 'Kyoto Cultural Basin' })
      ).toBeInTheDocument();
      expect(screen.getByText('Est.')).toBeInTheDocument();
    });

    // Search returning empty state
    await user.type(screen.getByLabelText('Search destinations'), 'UnknownPlace');
    await user.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() => {
      expect(screen.getByText('No destinations match your criteria')).toBeInTheDocument();
    });
  });

  it('renders destination details, handles save/unsave for authenticated customers, and handles missing map coordinates gracefully', async () => {
    const user = userEvent.setup();
    useAuthStore.getState().setSession({
      user: { id: 'c1', name: 'Maya', email: 'maya@example.com', role: 'CUSTOMER' },
      accessToken: 'jwt-customer',
    });

    let isSaved = false;
    globalThis.fetch = vi.fn(async (url, opts = {}) => {
      const urlStr = String(url);
      if (urlStr.endsWith('/destinations/kyoto-cultural-basin')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: { destination: SAMPLE_DESTINATION, related: [] },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (urlStr.endsWith('/saved-status')) {
        return new Response(
          JSON.stringify({ success: true, data: { saved: isSaved } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (urlStr.endsWith('/save') && opts.method === 'POST') {
        isSaved = true;
        return new Response(JSON.stringify({ success: true, data: {} }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (urlStr.endsWith('/save') && opts.method === 'DELETE') {
        isSaved = false;
        return new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    });

    render(
      <MemoryRouter initialEntries={['/discover/kyoto-cultural-basin']}>
        <Routes>
          <Route path="/discover/:slug" element={<DestinationDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Kyoto Cultural Basin')).toBeInTheDocument();
      expect(screen.getByText('Fushimi Inari')).toBeInTheDocument();
      expect(screen.getByText('Estimated')).toBeInTheDocument();
    });

    // Save then unsave
    await user.click(screen.getByRole('button', { name: 'Save Destination' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Saved' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Saved' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Save Destination' })).toBeInTheDocument();
    });

    // Missing coordinates fallback
    render(<DestinationMap destinations={[{ id: 'x', name: 'No Coords', latitude: null, longitude: null }]} />);
    expect(screen.getByText('Map coordinates unavailable')).toBeInTheDocument();
  });

  it('lists and removes saved destinations in SavedDestinationsPage', async () => {
    const user = userEvent.setup();
    useAuthStore.getState().setSession({
      user: { id: 'c1', name: 'Maya', email: 'maya@example.com', role: 'CUSTOMER' },
      accessToken: 'jwt-customer',
    });

    globalThis.fetch = vi.fn(async (url, opts = {}) => {
      if (String(url).includes('/destinations/saved')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              items: [
                {
                  savedId: 's1',
                  savedAt: new Date().toISOString(),
                  destination: SAMPLE_DESTINATION,
                },
              ],
            },
            meta: { page: 1, totalPages: 1, total: 1 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (String(url).endsWith('/save') && opts.method === 'DELETE') {
        return new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    });

    render(
      <MemoryRouter initialEntries={['/customer/saved']}>
        <SavedDestinationsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByRole('link', { name: 'Kyoto Cultural Basin' })
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => {
      expect(screen.getByText('No saved destinations yet')).toBeInTheDocument();
    });
  });

  it('protects admin routes and supports destination moderation & seller verification actions across themes', async () => {
    const user = userEvent.setup();
    useThemeStore.getState().setTheme('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    useAuthStore.getState().setSession({
      user: { id: 'c1', name: 'Customer', email: 'c@example.com', role: 'CUSTOMER' },
      accessToken: 'jwt-cust',
    });

    const firstRender = render(
      <MemoryRouter initialEntries={['/admin/destinations']}>
        <ProtectedRoute allowedRoles={['ADMIN']}>
          <AdminDestinationsPage />
        </ProtectedRoute>
      </MemoryRouter>
    );
    expect(screen.getByText('Access Restricted (403)')).toBeInTheDocument();
    firstRender.unmount();

    // Switch to ADMIN
    useAuthStore.getState().setSession({
      user: { id: 'a1', name: 'Admin', email: 'admin@example.com', role: 'ADMIN' },
      accessToken: 'jwt-admin',
    });

    let destStatus = 'PENDING_REVIEW';
    let sellerStatus = 'PENDING_VERIFICATION';

    globalThis.fetch = vi.fn(async (url, opts = {}) => {
      const urlStr = String(url);
      if (urlStr.includes('/admin/destinations') && (!opts.method || opts.method === 'GET')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              items: [{ ...SAMPLE_DESTINATION, status: destStatus }],
            },
            meta: { page: 1, totalPages: 1, total: 1 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (urlStr.endsWith('/publish') && opts.method === 'PATCH') {
        destStatus = 'PUBLISHED';
        return new Response(
          JSON.stringify({
            success: true,
            data: { destination: { ...SAMPLE_DESTINATION, status: 'PUBLISHED' } },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (urlStr.includes('/admin/sellers/verifications')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              items: [
                {
                  id: 'sel1',
                  name: 'Alpine Guides',
                  email: 'guides@example.com',
                  emailVerified: true,
                  sellerApplicationStatus: sellerStatus,
                  sellerVerificationHistory: [],
                  createdAt: new Date().toISOString(),
                },
              ],
            },
            meta: { page: 1, totalPages: 1, total: 1 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (urlStr.endsWith('/approve') && opts.method === 'PATCH') {
        sellerStatus = 'VERIFIED';
        return new Response(
          JSON.stringify({
            success: true,
            data: { seller: { id: 'sel1', sellerApplicationStatus: 'VERIFIED' } },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin/destinations']}>
        <AdminDestinationsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Kyoto Cultural Basin' })
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Publish' }));
    await user.click(screen.getByRole('button', { name: 'Publish Destination' }));
    await waitFor(() => {
      expect(screen.getByText(/Published "Kyoto Cultural Basin"/i)).toBeInTheDocument();
    });
    unmount();

    render(
      <MemoryRouter initialEntries={['/admin/verifications']}>
        <AdminSellerVerificationPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Alpine Guides')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    await user.click(screen.getByRole('button', { name: 'Approve Seller' }));
    await waitFor(() => {
      expect(screen.getByText(/Approved seller "Alpine Guides"/i)).toBeInTheDocument();
    });
  });
});
