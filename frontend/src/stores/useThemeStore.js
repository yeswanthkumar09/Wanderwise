import { create } from 'zustand';

const STORAGE_KEY = 'wanderwise-theme';

const getSystemPrefersDark = () => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
};

export const resolveThemeMode = (preference) => {
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  return getSystemPrefersDark() ? 'dark' : 'light';
};

export const applyThemeToDocument = (resolvedTheme) => {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', resolvedTheme);
  if (resolvedTheme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
};

const readStoredTheme = () => {
  if (typeof window === 'undefined') return 'system';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      return saved;
    }
  } catch {
    // Ignore storage access failures in restricted contexts
  }
  return 'system';
};

const initialPreference = readStoredTheme();
const initialResolved = resolveThemeMode(initialPreference);

export const useThemeStore = create((set, get) => ({
  theme: initialPreference,
  resolvedTheme: initialResolved,

  setTheme: (nextTheme) => {
    const validTheme =
      nextTheme === 'light' || nextTheme === 'dark' || nextTheme === 'system'
        ? nextTheme
        : 'system';
    const resolved = resolveThemeMode(validTheme);

    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(STORAGE_KEY, validTheme);
      }
    } catch {
      // Ignore storage access failures
    }

    applyThemeToDocument(resolved);
    set({ theme: validTheme, resolvedTheme: resolved });
  },

  syncSystemTheme: () => {
    const { theme } = get();
    if (theme !== 'system') return;
    const resolved = resolveThemeMode('system');
    applyThemeToDocument(resolved);
    set({ resolvedTheme: resolved });
  },
}));
