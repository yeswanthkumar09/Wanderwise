import { create } from 'zustand';
import {
  apiRequest,
  configureApiClientAuth,
  readCookie,
  refreshAccessTokenSingleFlight,
} from '@/services/apiClient';

/**
 * In-memory authentication session store.
 * Access tokens remain strictly in memory; refresh tokens reside solely in HttpOnly cookies.
 */
export const useAuthStore = create((set, get) => ({
  user: null,
  accessToken: null,
  status: 'idle', // 'idle' | 'loading' | 'authenticated' | 'unauthenticated'
  authError: null,

  setSession: ({ user, accessToken }) =>
    set({
      user,
      accessToken,
      status: user ? 'authenticated' : 'unauthenticated',
      authError: null,
    }),

  clearSession: () =>
    set({
      user: null,
      accessToken: null,
      status: 'unauthenticated',
      authError: null,
    }),

  bootstrapSession: async () => {
    const currentStatus = get().status;
    if (currentStatus === 'loading' || currentStatus === 'authenticated') {
      return get().user;
    }

    // Avoid firing an unnecessary POST /auth/refresh (and 401) for unauthenticated public visitors
    if (!readCookie('ww_csrf_token')) {
      set({ user: null, accessToken: null, status: 'unauthenticated' });
      return null;
    }

    set({ status: 'loading', authError: null });
    try {
      await refreshAccessTokenSingleFlight();
      return get().user;
    } catch {
      set({ user: null, accessToken: null, status: 'unauthenticated' });
      return null;
    }
  },

  login: async ({ email, password }) => {
    const res = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email, password },
      skipAuth: true,
    });
    set({
      user: res.data.user,
      accessToken: res.data.accessToken,
      status: 'authenticated',
      authError: null,
    });
    return res.data.user;
  },

  registerCustomer: async ({ name, email, password }) => {
    return apiRequest('/auth/register', {
      method: 'POST',
      body: { name, email, password },
      skipAuth: true,
    });
  },

  registerSeller: async ({ name, email, password }) => {
    return apiRequest('/auth/register-seller', {
      method: 'POST',
      body: { name, email, password },
      skipAuth: true,
    });
  },

  verifyEmail: async ({ email, code }) => {
    return apiRequest('/auth/verify-email', {
      method: 'POST',
      body: { email, code },
      skipAuth: true,
    });
  },

  resendVerification: async ({ email }) => {
    return apiRequest('/auth/resend-verification', {
      method: 'POST',
      body: { email },
      skipAuth: true,
    });
  },

  forgotPassword: async ({ email }) => {
    return apiRequest('/auth/forgot-password', {
      method: 'POST',
      body: { email },
      skipAuth: true,
    });
  },

  resetPassword: async ({ token, newPassword }) => {
    return apiRequest('/auth/reset-password', {
      method: 'POST',
      body: { token, newPassword },
      skipAuth: true,
    });
  },

  changePassword: async ({ currentPassword, newPassword }) => {
    const res = await apiRequest('/auth/change-password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    });
    set({ user: null, accessToken: null, status: 'unauthenticated' });
    return res;
  },

  fetchCurrentUser: async () => {
    const res = await apiRequest('/auth/me');
    set({ user: res.data.user, status: 'authenticated' });
    return res.data.user;
  },

  logout: async () => {
    try {
      await apiRequest('/auth/logout', {
        method: 'POST',
        skipAuth: true,
        retryOnAuthError: false,
      });
    } finally {
      set({ user: null, accessToken: null, status: 'unauthenticated', authError: null });
    }
  },
}));

configureApiClientAuth({
  getAccessToken: () => useAuthStore.getState().accessToken,
  onSessionRefreshed: (data) => useAuthStore.getState().setSession(data),
  onSessionExpired: () => useAuthStore.getState().clearSession(),
});

export function getRoleHomeRoute(role) {
  if (role === 'ADMIN') return '/admin/overview';
  if (role === 'SELLER') return '/seller/dashboard';
  return '/customer/dashboard';
}
