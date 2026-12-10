export type Theme = 'system' | 'light' | 'dark';

const KEY = 'svitlo-theme';

interface ThemeApi {
  get(): Theme;
  set(t: Theme): void;
}

declare global {
  interface Window {
    svitloTheme?: ThemeApi;
  }
}

/** Reads/writes the theme through the bootstrap script in index.html (falls back to localStorage). */
export const theme = {
  get(): Theme {
    if (typeof window === 'undefined') return 'system';
    if (window.svitloTheme) return window.svitloTheme.get();
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  },
  set(t: Theme): void {
    window.svitloTheme?.set(t);
  },
};
