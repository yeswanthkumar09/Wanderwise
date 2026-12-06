import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DestinationDetailPage } from '@/features/destinations/DestinationDetailPage';
import { CustomerBookingRequestsPage } from '@/features/marketplace/CustomerBookingRequestsPage';
import { ListingDetailPage } from '@/features/marketplace/ListingDetailPage';
import { MarketplacePage } from '@/features/marketplace/MarketplacePage';
import { formatGroupCapacity } from '@/features/marketplace/marketplace.utils';
import { ItineraryMap } from '@/features/trips/ItineraryMap';
import { useAuthStore } from '@/stores/useAuthStore';

describe('India-First Travel Knowledge & Provider Packages Frontend Integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: { id: 'cust1', name: 'Aarav', email: 'aarav@example.com', role: 'CUSTOMER' },
      accessToken: 'tok_123',
      status: 'authenticated',
    });
  });

  it('renders DestinationDetailPage with curated attractions, guides, indicative budgets, and sample itineraries', async () => {
    globalThis.fetch = vi.fn(async (url) => {
      const u = String(url);
      if (u.includes('/travel-data/destinations/jaipur-rajasthan')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              attractions: [
                {
                  _id: 'a1',
                  name: 'Amber Fort',
                  slug: 'amber-fort-jaipur',
                  shortDescription: 'Hilltop Rajput fortress complex.',
                  category: 'HISTORICAL',
                  recommendedVisitDuration: '3 hours',
                },
              ],
              guides: [
                {
                  _id: 'g1',
                  title: 'Before You Travel to Jaipur',
                  slug: 'jaipur-guide',
                  content: 'Plan morning fort visits.',
                  lastVerifiedAt: '2026-11-01T00:00:00.000Z',
                },
              ],
              budgets: [
                {
                  _id: 'b1',
                  currency: 'INR',
                  budgetLevel: 'MODERATE',
                  travelerType: 'SOLO',
                  dailyTotalEstimate: 4700,
                  accommodationEstimate: 2500,
                  foodEstimate: 900,
                  localTransportEstimate: 700,
                  estimationMethod: 'Indicative planning baseline only.',
                },
              ],
              sampleItineraries: [
                {
                  _id: 'i1',
                  title: '3-Day Jaipur Heritage Circuit',
                  durationDays: 3,
                  durationNights: 2,
                  description: 'Suggested heritage route.',
                  days: [
                    { dayNumber: 1, title: 'Walled City Walk', activities: ['Jantar Mantar'] },
                  ],
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('/destinations/jaipur-rajasthan')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              destination: {
                id: 'd1',
                name: 'Jaipur',
                slug: 'jaipur-rajasthan',
                country: 'India',
                stateProvince: 'Rajasthan',
                destinationType: 'CITY',
                shortDescription: 'Pink City of Rajasthan.',
                detailedDescription: 'Historic forts and bazaars in Rajasthan.',
                categories: ['HERITAGE'],
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
    });

    render(
      <MemoryRouter initialEntries={['/discover/jaipur-rajasthan']}>
        <Routes>
          <Route path="/discover/:slug" element={<DestinationDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('Amber Fort')).toBeInTheDocument();
    expect(screen.getByText('Before You Travel to Jaipur')).toBeInTheDocument();
    expect(screen.getByText(/INR 4700\/day/)).toBeInTheDocument();
    expect(screen.getByText('3-Day Jaipur Heritage Circuit')).toBeInTheDocument();
  });

  it('supports comparing packages in MarketplacePage and warns on different pricing units', async () => {
    const user = userEvent.setup();
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: {
            items: [
              {
                id: 'p1',
                title: 'Jaipur Fixed Tour',
                slug: 'jaipur-fixed-tour',
                shortDescription: 'Guided 3-day fixed departure.',
                category: 'TRAVEL_PACKAGES',
                serviceLocation: { city: 'Jaipur', country: 'India' },
                pricing: { amount: 15000, currency: 'INR', unit: 'PER_PERSON', pricingType: 'FIXED' },
                packageDetails: { packageType: 'FIXED_DEPARTURE', durationDays: 3, durationNights: 2 },
              },
              {
                id: 'p2',
                title: 'Jaipur Private Group',
                slug: 'jaipur-private-group',
                shortDescription: 'Flexible private group package.',
                category: 'TRAVEL_PACKAGES',
                serviceLocation: { city: 'Jaipur', country: 'India' },
                pricing: { amount: 45000, currency: 'INR', unit: 'PER_GROUP', pricingType: 'ESTIMATED' },
                packageDetails: { packageType: 'FLEXIBLE', durationDays: 2, durationNights: 1 },
              },
            ],
            facets: { countries: ['India'] },
          },
          meta: { page: 1, totalPages: 1, total: 2 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    render(
      <MemoryRouter>
        <MarketplacePage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Jaipur Fixed Tour')).toBeInTheDocument();
    const checkboxes = screen.getAllByRole('checkbox');
    await user.click(checkboxes[0]);
    await user.click(checkboxes[1]);
    await user.click(screen.getByRole('button', { name: /Compare \(2\)/i }));

    expect(await screen.findByText(/different pricing units/i)).toBeInTheDocument();
  });

  it('renders fixed-departure schedule selector on ListingDetailPage and explicit trip creation on CustomerBookingRequestsPage', async () => {
    const user = userEvent.setup();
    const createTripSpy = vi.fn();

    globalThis.fetch = vi.fn(async (url, opts) => {
      const u = String(url);
      if (u.includes('/marketplace/listings/jaipur-fixed')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              listing: {
                id: 'p1',
                title: 'Jaipur Fixed Departure',
                slug: 'jaipur-fixed',
                category: 'TRAVEL_PACKAGES',
                shortDescription: 'Fixed departure heritage tour.',
                detailedDescription: 'Three days exploring Jaipur landmarks.',
                serviceLocation: { city: 'Jaipur', country: 'India' },
                pricing: { amount: 15000, currency: 'INR', unit: 'PER_PERSON', pricingType: 'FIXED' },
                packageDetails: {
                  packageType: 'FIXED_DEPARTURE',
                  durationDays: 3,
                  durationNights: 2,
                  itinerary: [{ dayNumber: 1, title: 'Walled City', activities: ['Jantar Mantar'] }],
                  departureSchedules: [
                    {
                      scheduleId: 'sched-1',
                      startDate: '2027-11-10T00:00:00.000Z',
                      endDate: '2027-11-12T00:00:00.000Z',
                      capacity: 12,
                      minGroupSize: 2,
                    },
                  ],
                },
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('/customer/booking-requests/b1/create-trip') && opts?.method === 'POST') {
        createTripSpy();
        return new Response(
          JSON.stringify({ success: true, data: { trip: { id: 'trip-99' } } }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('/customer/booking-requests')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              items: [
                {
                  id: 'b1',
                  status: 'ACCEPTED',
                  requestedDate: '2027-11-10T00:00:00.000Z',
                  requestedGroupSize: 2,
                  departureLabel: '2027-11-10 to 2027-11-12',
                  listing: { id: 'p1', title: 'Jaipur Fixed Departure', slug: 'jaipur-fixed' },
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
      <MemoryRouter initialEntries={['/marketplace/jaipur-fixed']}>
        <Routes>
          <Route path="/marketplace/:slug" element={<ListingDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('Day 1: Walled City')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Request Booking/i }));
    expect(screen.getByLabelText('Select Departure Schedule')).toBeInTheDocument();

    render(
      <MemoryRouter initialEntries={['/customer/booking-requests']}>
        <Routes>
          <Route path="/customer/booking-requests" element={<CustomerBookingRequestsPage />} />
          <Route path="/customer/trips/:tripId" element={<div>Trip Created Route</div>} />
        </Routes>
      </MemoryRouter>
    );

    const createBtn = await screen.findByRole('button', { name: /Create Personal Trip/i });
    await user.click(createBtn);
    await waitFor(() => expect(createTripSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Trip Created Route')).toBeInTheDocument();
  });

  it('formats nullable package groupCapacity honestly without infinity symbols and renders unmapped itinerary fallback', async () => {
    expect(formatGroupCapacity({ min: 2, max: 8 })).toBe('2–8 travelers');
    expect(formatGroupCapacity({ min: 2, max: null })).toBe(
      'Minimum 2 travelers (provider has not specified a maximum)'
    );
    expect(formatGroupCapacity({ min: null, max: null })).toBeNull();
    expect(formatGroupCapacity({ min: 1, max: null })).not.toContain('∞');

    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: {
            listing: {
              id: 'p-min-only',
              title: 'Jaipur Open Group Heritage Walk',
              slug: 'jaipur-open-walk',
              category: 'TRAVEL_PACKAGES',
              shortDescription: 'Minimum two travelers required, no upper cap listed.',
              detailedDescription: 'Guided heritage walk around Old City landmarks.',
              serviceLocation: { city: 'Jaipur', country: 'India' },
              groupCapacity: { min: 2, max: null },
              pricing: { amount: 2500, currency: 'INR', unit: 'PER_PERSON', pricingType: 'FIXED' },
              packageDetails: {
                packageType: 'FLEXIBLE',
                durationDays: 1,
                durationNights: 0,
                itinerary: [],
              },
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    render(
      <MemoryRouter initialEntries={['/marketplace/jaipur-open-walk']}>
        <Routes>
          <Route path="/marketplace/:slug" element={<ListingDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(
      await screen.findByText(/Minimum 2 travelers \(provider has not specified a maximum\)/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/∞/)).not.toBeInTheDocument();

    render(
      <ItineraryMap
        activities={[
          { id: 'c1', title: 'Custom Bazaar Stroll', coordinates: { lat: null, lng: null } },
        ]}
      />
    );
    expect(screen.getByText('No mappable coordinates for this selection')).toBeInTheDocument();
    expect(screen.getByText(/Custom Bazaar Stroll/i)).toBeInTheDocument();
  });
});
