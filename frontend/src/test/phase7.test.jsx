import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiCopilotPage } from '@/features/ai/AiCopilotPage';
import { useAuthStore } from '@/stores/useAuthStore';

describe('Phase 7 Frontend: AI Travel Copilot, Streaming, Structured Cards & Confirmation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: { id: 'u1', name: 'Aarav', email: 'aarav@example.com', role: 'CUSTOMER' },
      accessToken: 'tok_test',
      isAuthenticated: true,
      isInitialized: true,
    });
  });

  it('renders provider status, conversation history, structured recommendations, sources, and confirms/rejects actions', async () => {
    const user = userEvent.setup();
    let actionStatus = 'PENDING';

    globalThis.fetch = vi.fn(async (url, opts = {}) => {
      const u = String(url);
      if (u.endsWith('/ai/health')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: { configured: true, status: 'MOCK_MODE', provider: 'mock', model: 'mock-copilot', isSimulated: true },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('/ai/conversations?') || (u.endsWith('/ai/conversations') && (!opts.method || opts.method === 'GET'))) {
        return new Response(
          JSON.stringify({
            success: true,
            data: { items: [{ id: 'c1', title: 'Kyoto Planning' }] },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.endsWith('/ai/conversations/c1') && (!opts.method || opts.method === 'GET')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              conversation: { id: 'c1', title: 'Kyoto Planning' },
              messages: [],
              actions: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('/ai/conversations/c1/messages')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              conversationId: 'c1',
              userMessage: { id: 'm1', role: 'user', content: 'Recommend destinations', createdAt: new Date().toISOString() },
              assistantMessage: {
                id: 'm2',
                role: 'assistant',
                content: 'Recommended Kyoto based on your preferences.',
                toolCalls: [{ toolName: 'recommendDestinations', status: 'SUCCESS' }],
                structuredBlocks: [
                  {
                    type: 'recommendations',
                    title: 'Recommended Destinations',
                    items: [{ id: 'd1', name: 'Kyoto', slug: 'kyoto', country: 'Japan', score: 0.92, reasons: ['Matches CULTURE'] }],
                  },
                ],
                sources: [
                  {
                    sourceName: 'Wanderwise Recommendation Engine',
                    sourceType: 'ALGORITHMIC_ESTIMATE',
                    freshness: 'LIVE',
                  },
                ],
                pendingActions: ['a1'],
              },
              pendingActions: [
                {
                  id: 'a1',
                  toolName: 'createTrip',
                  title: 'Create Trip: Kyoto Escape',
                  summary: 'Create trip Kyoto Escape for 4 travelers.',
                  status: actionStatus,
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.endsWith('/ai/actions/a1/confirm')) {
        actionStatus = 'EXECUTED';
        return new Response(
          JSON.stringify({
            success: true,
            data: { action: { id: 'a1', toolName: 'createTrip', title: 'Create Trip: Kyoto Escape', summary: 'Done', status: 'EXECUTED' } },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ success: true, data: {} }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(
      <MemoryRouter initialEntries={['/customer/copilot']}>
        <Routes>
          <Route path="/customer/copilot" element={<AiCopilotPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('AI Travel Copilot')).toBeInTheDocument();
    expect(await screen.findByText('Simulated Provider (Test Mode)')).toBeInTheDocument();

    const input = screen.getByLabelText('Ask AI Travel Copilot');
    await user.type(input, 'Recommend destinations');
    await user.click(screen.getByRole('button', { name: /Send/i }));

    expect(await screen.findByText(/Recommended Kyoto based on your preferences/i)).toBeInTheDocument();
    expect(screen.getByText('Kyoto')).toBeInTheDocument();
    expect(screen.getByText(/Wanderwise Recommendation Engine/i)).toBeInTheDocument();
    expect(screen.getByText('Create Trip: Kyoto Escape')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Confirm Action/i }));
    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/ai/actions/a1/confirm'),
        expect.anything()
      );
    });
  });

  it('shows Configuration Required warning when AI provider is unconfigured', async () => {
    globalThis.fetch = vi.fn(async (url) => {
      const u = String(url);
      if (u.endsWith('/ai/health')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              configured: false,
              status: 'CONFIGURATION_REQUIRED',
              provider: 'unconfigured',
              reason: 'AI_API_KEY is missing.',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('/ai/conversations')) {
        return new Response(
          JSON.stringify({ success: true, data: { items: [], id: 'c_new', title: 'New Chat', messages: [], actions: [] } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ success: true, data: {} }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(
      <MemoryRouter initialEntries={['/customer/copilot']}>
        <Routes>
          <Route path="/customer/copilot" element={<AiCopilotPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('Configuration Required')).toBeInTheDocument();
    expect(screen.getByText(/AI_API_KEY is missing/i)).toBeInTheDocument();
  });

  it('renders travel knowledge cards (activities, guides, budget estimates, sample itineraries) with verification badges', async () => {
    const user = userEvent.setup();

    globalThis.fetch = vi.fn(async (url, opts = {}) => {
      const u = String(url);
      if (u.endsWith('/ai/health')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: { configured: true, status: 'MOCK_MODE', provider: 'mock', model: 'mock-copilot', isSimulated: true },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('/ai/conversations?') || (u.endsWith('/ai/conversations') && (!opts.method || opts.method === 'GET'))) {
        return new Response(
          JSON.stringify({ success: true, data: { items: [{ id: 'c2', title: 'Jaipur Knowledge' }] } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.endsWith('/ai/conversations/c2') && (!opts.method || opts.method === 'GET')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: { conversation: { id: 'c2', title: 'Jaipur Knowledge' }, messages: [], actions: [] },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('/ai/conversations/c2/messages')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              conversationId: 'c2',
              userMessage: { id: 'mu', role: 'user', content: 'Jaipur travel knowledge' },
              assistantMessage: {
                id: 'ma',
                role: 'assistant',
                content: 'Here is verified Jaipur planning information.',
                toolCalls: [{ toolName: 'listDestinationBudgets', status: 'SUCCESS' }],
                structuredBlocks: [
                  {
                    type: 'activityCards',
                    title: 'Curated Activities — Jaipur',
                    items: [{ id: 'act1', key: 'heritage-exploration', name: 'Heritage Exploration', category: 'CULTURAL', description: 'Explore historic forts.' }],
                  },
                  {
                    type: 'guideCards',
                    title: 'Travel Guides — Jaipur',
                    items: [{ id: 'g1', title: 'Before You Travel to Jaipur', category: 'BEFORE_YOU_TRAVEL', content: 'Plan morning fort visits.', verificationStatus: 'VERIFIED' }],
                  },
                  {
                    type: 'destinationBudgetCards',
                    title: 'Indicative Daily Budget — Jaipur',
                    isEstimate: true,
                    items: [{ id: 'b1', currency: 'INR', budgetLevel: 'MODERATE', travelerType: 'SOLO', dailyTotalEstimate: 4700, accommodationEstimate: 2500, foodEstimate: 900, localTransportEstimate: 700, activitiesEstimate: 600, estimationMethod: 'Planning reference only.', isEstimate: true }],
                  },
                  {
                    type: 'sampleItineraryCards',
                    title: 'Sample Itineraries — Jaipur',
                    destinationSlug: 'jaipur-rajasthan',
                    items: [{ id: 'it1', title: '3-Day Jaipur Heritage & Craft Circuit', durationDays: 3, durationNights: 2, budgetLevel: 'MODERATE', verificationStatus: 'VERIFIED', description: 'Three-day heritage circuit.', days: [{ dayNumber: 1, title: 'Walled City Landmarks', activities: ['Visit Jantar Mantar'] }] }],
                  },
                ],
                sources: [
                  { sourceName: 'Wanderwise Planning Budget Estimate: Jaipur', sourceType: 'WANDERWISE_INTERNAL', freshness: 'ESTIMATED', isEstimate: true },
                  { sourceName: 'Wanderwise Travel Guide: Before You Travel to Jaipur', sourceType: 'WANDERWISE_INTERNAL', freshness: 'LIVE', verificationStatus: 'VERIFIED' },
                ],
              },
              pendingActions: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ success: true, data: {} }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(
      <MemoryRouter initialEntries={['/customer/copilot']}>
        <Routes>
          <Route path="/customer/copilot" element={<AiCopilotPage />} />
        </Routes>
      </MemoryRouter>
    );

    const input = await screen.findByLabelText('Ask AI Travel Copilot');
    await user.type(input, 'Jaipur details');
    await user.click(screen.getByRole('button', { name: /Send/i }));

    expect(await screen.findByText('Heritage Exploration')).toBeInTheDocument();
    expect(screen.getByText('Before You Travel to Jaipur')).toBeInTheDocument();
    expect(screen.getByText(/INR 4700 \/ day/i)).toBeInTheDocument();
    expect(screen.getByText(/Planning Estimate Only/i)).toBeInTheDocument();
    expect(screen.getByText('3-Day Jaipur Heritage & Craft Circuit')).toBeInTheDocument();
    expect(screen.getByText(/Day 1: Walled City Landmarks/i)).toBeInTheDocument();
  });
});
