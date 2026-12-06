import { create } from 'zustand';

const SIDEBAR_STORAGE_KEY = 'wanderwise-sidebar-collapsed';

const readCollapsedPreference = () => {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
};

export const useLayoutStore = create((set) => ({
  sidebarCollapsed: readCollapsedPreference(),
  mobileNavOpen: false,

  toggleSidebarCollapsed: () =>
    set((state) => {
      const next = !state.sidebarCollapsed;
      try {
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
        }
      } catch {
        // Ignore storage errors
      }
      return { sidebarCollapsed: next };
    }),

  setSidebarCollapsed: (collapsed) => {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(Boolean(collapsed)));
      }
    } catch {
      // Ignore storage errors
    }
    set({ sidebarCollapsed: Boolean(collapsed) });
  },

  setMobileNavOpen: (open) => set({ mobileNavOpen: Boolean(open) }),
  toggleMobileNav: () => set((state) => ({ mobileNavOpen: !state.mobileNavOpen })),
  closeMobileNav: () => set({ mobileNavOpen: false }),
}));
