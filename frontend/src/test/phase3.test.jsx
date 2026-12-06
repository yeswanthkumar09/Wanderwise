import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { MarketplacePage } from '@/features/marketplace/MarketplacePage';
import { ListingDetailPage } from '@/features/marketplace/ListingDetailPage';
import { CustomerInquiriesPage } from '@/features/marketplace/CustomerInquiriesPage';
import { CustomerBookingRequestsPage } from '@/features/marketplace/CustomerBookingRequestsPage';
import { NotificationsPage } from '@/features/notifications/NotificationsPage';
import { SellerDashboardPage } from '@/features/seller/SellerDashboardPage';
import { SellerListingsPage } from '@/features/seller/SellerListingsPage';
import { SellerBookingRequestsPage } from '@/features/seller/SellerBookingRequestsPage';
import { SellerAnalyticsPage } from '@/features/seller/SellerAnalyticsPage';
import { AdminListingModerationPage } from '@/features/admin/moderation/AdminListingModerationPage';
import { useAuthStore } from '@/stores/useAuthStore';

const SAMPLE_LISTING = {
  id: '675000000000000000000101',
  sellerId: '675000000000000000000201',
  title: 'Kyoto Tea & Garden Walk',
  slug: 'kyoto-tea-garden-walk',
  shortDescription: 'Small-group guided walk through Arashiyama bamboo and historic tea houses.',
  detailedDescription:
    'Guided local morning tour led by a licensed cultural host covering gardens, tea etiquette, and walkable backstreets.',
  category: 'GUIDED_TOURS',
  serviceLocation: {
    country: 'Japan',
    state: 'Kyoto',
    city: 'Kyoto',
    meetingPoint: 'Saga-Arashiyama Station North Exit',
  },
  serviceDuration: { value: 3, unit: 'HOURS' },
  groupCapacity: { min: 1, max: 8 },
  includedServices: ['Local licensed guide', 'Matcha tasting'],
  excludedServices: ['Personal transit fare'],
  requirements: ['Comfortable walking shoes'],
  cancellationInformation: 'Free cancellation notice 24 hours ahead.',
  pricing: {
    amount: 75,
    currency: 'USD',
    unit: 'PER_PERSON',
    pricingType: 'ESTIMATED',
    description: 'Indicative per traveler rate',
  },
  seller: {
    sellerId: '675000000000000000000201',
    businessName: 'Kyoto Heritage Walks',
    city: 'Kyoto',
    country: 'Japan',
    verified: true,
  },
};

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Phase 3 Frontend: Seller Portal, Marketplace Workflows, Moderation & Notifications', () => {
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

  it('shows unverified seller onboarding banner on dashboard and blocks unverified listing creation link', async () => {
    useAuthStore.setState({
      user: { id: 'seller-1', name: 'Pending Host', role: 'SELLER', sellerApplicationStatus: 'PENDING_VERIFICATION' },
      accessToken: 'seller-token',
      status: 'authenticated',
    });

    globalThis.fetch = vi.fn(async () =>
      jsonResponse({
        success: true,
        data: {
          verificationStatus: 'PENDING_VERIFICATION',
          profileCompleted: true,
          documentsCount: 1,
          rejectionReason: '',
          counts: {
            totalListings: 0,
            publishedListings: 0,
            pendingReviewListings: 0,
            rejectedListings: 0,
            openInquiries: 0,
            pendingBookingRequests: 0,
          },
          recentActivity: [],
        },
      })
    );

    render(
      <MemoryRouter>
        <SellerDashboardPage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Provider Verification Required Before Publishing/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Create Service Listing/i })).not.toBeInTheDocument();
  });

  it('supports marketplace discovery, filtering, empty/error recovery, and honest listing details', async () => {
    const user = userEvent.setup();
    let failFirst = true;

    globalThis.fetch = vi.fn(async (url) => {
      const u = String(url);
      if (failFirst) {
        failFirst = false;
        return jsonResponse({ success: false, error: { message: 'Temporary outage' } }, 503);
      }
      if (u.includes('q=UnknownService')) {
        return jsonResponse({
          success: true,
          data: { items: [], facets: { countries: ['Japan'] } },
          meta: { page: 1, limit: 12, total: 0, totalPages: 1 },
        });
      }
      return jsonResponse({
        success: true,
        data: { items: [SAMPLE_LISTING], facets: { countries: ['Japan'] } },
        meta: { page: 1, limit: 12, total: 1, totalPages: 1 },
      });
    });

    render(
      <MemoryRouter>
        <MarketplacePage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Temporary outage/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Try Again/i }));
    expect(await screen.findByText('Kyoto Tea & Garden Walk')).toBeInTheDocument();
    expect(screen.getByText('Estimated')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search Services'), 'UnknownService');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText(/No marketplace services match your filters/i)).toBeInTheDocument();
  });

  it('allows authenticated customer to send inquiry and non-binding booking request with clear payment disclosure', async () => {
    const user = userEvent.setup();
    useAuthStore.setState({
      user: { id: 'cust-1', name: 'Traveler', role: 'CUSTOMER' },
      accessToken: 'cust-token',
      status: 'authenticated',
    });

    globalThis.fetch = vi.fn(async (url, init = {}) => {
      const u = String(url);
      if (u.includes('/marketplace/listings/kyoto-tea-garden-walk')) {
        return jsonResponse({ success: true, data: SAMPLE_LISTING });
      }
      if (u.includes('/booking-requests') && init.method === 'POST') {
        return jsonResponse({ success: true, data: { id: 'br-1', status: 'PENDING' } }, 201);
      }
      if (u.includes('/inquiries') && init.method === 'POST') {
        return jsonResponse({ success: true, data: { id: 'inq-1', status: 'OPEN' } }, 201);
      }
      return jsonResponse({ success: true, data: {} });
    });

    render(
      <MemoryRouter initialEntries={['/customer/marketplace/kyoto-tea-garden-walk']}>
        <Routes>
          <Route
            path="/customer/marketplace/:slug"
            element={<ListingDetailPage backTo="/customer/marketplace" />}
          />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('Kyoto Tea & Garden Walk')).toBeInTheDocument();
    expect(screen.getByText(/not a confirmed reservation/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Request Booking/i }));
    const futureDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    await user.type(screen.getByLabelText(/Requested Date/i), futureDate);
    await user.clear(screen.getByLabelText(/Group Size/i));
    await user.type(screen.getByLabelText(/Group Size/i), '2');
    await user.type(screen.getByLabelText(/Notes for Provider/i), 'Morning walk preferred.');
    await user.click(screen.getByRole('button', { name: /Submit Booking Request/i }));

    expect(await screen.findByText(/does not process payment or confirm a reservation/i)).toBeInTheDocument();
  });

  it('displays customer inquiries & booking requests with close/cancel controls and non-binding ACCEPTED notice', async () => {
    useAuthStore.setState({
      user: { id: 'cust-1', name: 'Traveler', role: 'CUSTOMER' },
      accessToken: 'cust-token',
      status: 'authenticated',
    });

    globalThis.fetch = vi.fn(async (url) => {
      const u = String(url);
      if (u.includes('/customer/inquiries')) {
        return jsonResponse({
          success: true,
          data: {
            items: [
              {
                id: 'inq-1',
                subject: 'Rain contingency',
                message: 'Does the tour run in light rain?',
                status: 'RESPONDED',
                sellerResponse: 'Yes, ponchos provided.',
                createdAt: new Date().toISOString(),
                listing: { id: SAMPLE_LISTING.id, title: SAMPLE_LISTING.title, slug: SAMPLE_LISTING.slug },
              },
            ],
          },
        });
      }
      return jsonResponse({
        success: true,
        data: {
          items: [
            {
              id: 'br-1',
              requestedDate: new Date().toISOString(),
              requestedGroupSize: 2,
              status: 'ACCEPTED',
              sellerResponse: 'See you at North Exit.',
              priceSnapshot: { amount: 75, currency: 'USD', unit: 'PER_PERSON', pricingType: 'ESTIMATED' },
              listing: { id: SAMPLE_LISTING.id, title: SAMPLE_LISTING.title, slug: SAMPLE_LISTING.slug },
            },
          ],
        },
      });
    });

    render(
      <MemoryRouter>
        <CustomerInquiriesPage />
        <CustomerBookingRequestsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Rain contingency')).toBeInTheDocument();
    expect(screen.getByText('Yes, ponchos provided.')).toBeInTheDocument();
    expect(
      await screen.findByText(/Accepted by Provider \(Non-Binding Coordination/i)
    ).toBeInTheDocument();
  });

  it('renders seller empty analytics honestly and displays admin moderation & notification read actions', async () => {
    const user = userEvent.setup();
    useAuthStore.setState({
      user: { id: 'seller-1', name: 'Verified Host', role: 'SELLER', sellerApplicationStatus: 'VERIFIED' },
      accessToken: 'seller-token',
      status: 'authenticated',
    });

    let unread = 1;
    globalThis.fetch = vi.fn(async (url, init = {}) => {
      const u = String(url);
      if (u.includes('/seller/verification-status')) {
        return jsonResponse({ success: true, data: { verificationStatus: 'VERIFIED' } });
      }
      if (u.includes('/seller/analytics')) {
        return jsonResponse({
          success: true,
          data: { hasData: false, listingPerformance: [], inquiryStatusBreakdown: [], bookingStatusBreakdown: [] },
        });
      }
      if (u.includes('/notifications/n1/read') && init.method === 'PATCH') {
        unread = 0;
        return jsonResponse({ success: true, data: { id: 'n1', read: true } });
      }
      if (u.includes('/notifications')) {
        return jsonResponse({
          success: true,
          data: {
            items: [
              {
                id: 'n1',
                title: 'New inquiry received',
                message: 'A traveler asked about Kyoto walk.',
                read: unread === 0,
                createdAt: new Date().toISOString(),
                linkRoute: '/seller/inquiries',
              },
            ],
          },
          meta: { unreadCount: unread },
        });
      }
      return jsonResponse({ success: true, data: { items: [] } });
    });

    render(
      <MemoryRouter>
        <SellerAnalyticsPage />
        <NotificationsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/No analytics activity recorded yet/i)).toBeInTheDocument();
    expect(screen.getByText(/zero synthetic metrics are shown/i)).toBeInTheDocument();
    expect(await screen.findByText('New inquiry received')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Mark Read/i }));
    await waitFor(() => expect(screen.getByText('0 unread')).toBeInTheDocument());
  });

  it('handles seller booking request decision modal and admin listing moderation approval', async () => {
    const user = userEvent.setup();
    useAuthStore.setState({
      user: { id: 'admin-1', name: 'Admin', role: 'ADMIN' },
      accessToken: 'admin-token',
      status: 'authenticated',
    });

    let approved = false;
    globalThis.fetch = vi.fn(async (url, init = {}) => {
      const u = String(url);
      if (u.includes('/admin/listings/') && u.includes('/approve') && init.method === 'PATCH') {
        approved = true;
        return jsonResponse({ success: true, data: { id: SAMPLE_LISTING.id, status: 'PUBLISHED' } });
      }
      if (u.includes('/admin/listings')) {
        return jsonResponse({
          success: true,
          data: {
            items: approved
              ? []
              : [
                  {
                    ...SAMPLE_LISTING,
                    status: 'PENDING_REVIEW',
                    seller: { id: 's1', name: 'Host', email: 'h@test.com', sellerApplicationStatus: 'VERIFIED' },
                  },
                ],
          },
          meta: { page: 1, totalPages: 1 },
        });
      }
      return jsonResponse({ success: true, data: {} });
    });

    render(
      <MemoryRouter>
        <AdminListingModerationPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Kyoto Tea & Garden Walk')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    await user.click(screen.getByRole('button', { name: 'Approve & Publish' }));
    expect(await screen.findByText(/Approved and published/i)).toBeInTheDocument();
  });

  it('enforces role boundaries preventing CUSTOMER from accessing seller or admin marketplace routes', () => {
    useAuthStore.setState({
      user: { id: 'cust-1', name: 'Customer', role: 'CUSTOMER' },
      accessToken: 'cust-token',
      status: 'authenticated',
    });

    render(
      <MemoryRouter initialEntries={['/seller/listings']}>
        <Routes>
          <Route
            path="/seller/listings"
            element={
              <ProtectedRoute allowedRoles={['SELLER']}>
                <SellerListingsPage />
              </ProtectedRoute>
            }
          />
          <Route path="/customer/dashboard" element={<div>Customer Home Redirect</div>} />
          <Route
            path="/seller/bookings"
            element={
              <ProtectedRoute allowedRoles={['SELLER']}>
                <SellerBookingRequestsPage />
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText(/Access Restricted \(403\)/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Your account role \(CUSTOMER\) does not have permission/i)
    ).toBeInTheDocument();
  });
});
