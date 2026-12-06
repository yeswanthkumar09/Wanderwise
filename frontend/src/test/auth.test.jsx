import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { apiRequest } from '@/services/apiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { LoginPage } from '@/pages/auth/LoginPage';
import { RegisterPage } from '@/pages/auth/RegisterPage';
import { VerifyEmailPage } from '@/pages/auth/VerifyEmailPage';
import { TopBar } from '@/components/navigation/TopBar';
import { ROLE_WORKSPACE_META } from '@/config/navigation';

describe('Frontend Auth Store, API Client & Auth Flows', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    useAuthStore.setState({
      user: null,
      accessToken: null,
      status: 'unauthenticated',
      authError: null,
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('deduplicates concurrent refresh requests when multiple protected requests fail with TOKEN_EXPIRED', async () => {
    useAuthStore.getState().setSession({
      user: { id: 'u1', name: 'Maya', email: 'maya@example.com', role: 'CUSTOMER' },
      accessToken: 'expired-token',
    });

    let refreshCalls = 0;
    global.fetch = vi.fn(async (url, options = {}) => {
      if (String(url).endsWith('/auth/refresh')) {
        refreshCalls += 1;
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              accessToken: 'fresh-token',
              user: { id: 'u1', name: 'Maya', email: 'maya@example.com', role: 'CUSTOMER' },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (options.headers?.Authorization === 'Bearer expired-token') {
        return new Response(
          JSON.stringify({
            success: false,
            error: { code: 'TOKEN_EXPIRED', message: 'Access token has expired' },
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({ success: true, data: { ok: true } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const [res1, res2] = await Promise.all([
      apiRequest('/auth/me'),
      apiRequest('/users/me'),
    ]);

    expect(res1.success).toBe(true);
    expect(res2.success).toBe(true);
    expect(refreshCalls).toBe(1);
    expect(useAuthStore.getState().accessToken).toBe('fresh-token');
    expect(window.localStorage.getItem('accessToken')).toBeNull();
  });

  it('authenticates via LoginPage and routes to role-specific workspace', async () => {
    const user = userEvent.setup();
    global.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: {
            accessToken: 'jwt-seller',
            user: {
              id: 's1',
              name: 'Alpine Guides',
              email: 'seller@example.com',
              role: 'SELLER',
              emailVerified: true,
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    render(
      <MemoryRouter initialEntries={['/auth/login']}>
        <Routes>
          <Route path="/auth/login" element={<LoginPage />} />
          <Route path="/seller/dashboard" element={<div>Seller Workspace Landed</div>} />
        </Routes>
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/Email Address/i), 'seller@example.com');
    await user.type(screen.getByLabelText(/Password/i), 'WanderWise123');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));

    await waitFor(() => {
      expect(screen.getByText('Seller Workspace Landed')).toBeInTheDocument();
    });
  });

  it('handles customer registration and navigates to email verification page', async () => {
    const user = userEvent.setup();
    global.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: { user: { id: 'c1', role: 'CUSTOMER', emailVerified: false } },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      )
    );

    render(
      <MemoryRouter initialEntries={['/auth/register']}>
        <Routes>
          <Route path="/auth/register" element={<RegisterPage accountType="CUSTOMER" />} />
          <Route path="/auth/verify-email" element={<VerifyEmailPage />} />
        </Routes>
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/Full Name/i), 'Maya Lin');
    await user.type(screen.getByLabelText(/Email Address/i), 'maya@example.com');
    await user.type(screen.getByLabelText(/Password/i), 'WanderWise123');
    await user.click(screen.getByRole('button', { name: 'Create Traveler Account' }));

    await waitFor(() => {
      expect(screen.getByText('Verify your email address')).toBeInTheDocument();
    });
  });

  it('enforces ProtectedRoute redirects and role restrictions without exposing admin views', () => {
    render(
      <MemoryRouter initialEntries={['/admin/overview']}>
        <Routes>
          <Route path="/auth/login" element={<div>Redirected To Login</div>} />
          <Route
            path="/admin/overview"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <div>Admin Secret</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText('Redirected To Login')).toBeInTheDocument();

    useAuthStore.getState().setSession({
      user: { id: 'c1', name: 'Customer', email: 'c@example.com', role: 'CUSTOMER' },
      accessToken: 'jwt-cust',
    });

    render(
      <MemoryRouter initialEntries={['/admin/overview']}>
        <Routes>
          <Route
            path="/admin/overview"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <div>Admin Secret</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText('Access Restricted (403)')).toBeInTheDocument();
    expect(screen.queryByText('Admin Secret')).not.toBeInTheDocument();
  });

  it('signs out via TopBar profile menu and clears auth store', async () => {
    const user = userEvent.setup();
    useAuthStore.getState().setSession({
      user: { id: 'c1', name: 'Maya Lin', email: 'maya@example.com', role: 'CUSTOMER' },
      accessToken: 'jwt-cust',
    });

    global.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    render(
      <MemoryRouter initialEntries={['/customer/dashboard']}>
        <Routes>
          <Route
            path="/customer/dashboard"
            element={<TopBar roleMeta={ROLE_WORKSPACE_META.customer} pageTitle="Dashboard" />}
          />
          <Route path="/auth/login" element={<div>Signed Out Screen</div>} />
        </Routes>
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /Maya Lin/i }));
    await user.click(screen.getByRole('menuitem', { name: /Sign Out/i }));

    await waitFor(() => {
      expect(screen.getByText('Signed Out Screen')).toBeInTheDocument();
      expect(useAuthStore.getState().accessToken).toBeNull();
      expect(useAuthStore.getState().status).toBe('unauthenticated');
    });
  });
});
