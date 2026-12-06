import { create } from 'zustand';
import i18n, { applyDirectionAndTheme } from '../i18n';

export interface UserSummary {
  id: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  profile?: {
    bio?: string | null;
    jobTitle?: string | null;
    locale?: string;
    theme?: string;
    timezone?: string;
  } | null;
}

interface AppState {
  user: UserSummary | null;
  accessToken: string | null;
  refreshToken: string | null;
  activeWorkspaceId: string | null;
  locale: 'en' | 'ar';
  theme: 'light' | 'dark';
  setAuth: (data: { user: UserSummary; accessToken: string; refreshToken: string }) => void;
  setActiveWorkspaceId: (id: string | null) => void;
  setLocale: (locale: 'en' | 'ar') => void;
  setTheme: (theme: 'light' | 'dark') => void;
  clearAuth: () => void;
}

// One-time migration to ensure Arabic is activated as primary default language
if (!localStorage.getItem('tf_arabic_primary_v1')) {
  localStorage.setItem('tf_locale', 'ar');
  localStorage.setItem('tf_arabic_primary_v1', '1');
}

const initialLocale = (localStorage.getItem('tf_locale') === 'en' ? 'en' : 'ar') as 'en' | 'ar';
const initialTheme = (localStorage.getItem('tf_theme') === 'dark' ? 'dark' : 'light') as 'light' | 'dark';
applyDirectionAndTheme(initialLocale, initialTheme);
i18n.changeLanguage(initialLocale);

export const useAppStore = create<AppState>((set, get) => ({
  user: (() => {
    try {
      const raw = sessionStorage.getItem('tf_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })(),
  accessToken: sessionStorage.getItem('tf_access_token'),
  refreshToken: sessionStorage.getItem('tf_refresh_token'),
  activeWorkspaceId: localStorage.getItem('tf_workspace_id'),
  locale: initialLocale,
  theme: initialTheme,

  setAuth: ({ user, accessToken, refreshToken }) => {
    sessionStorage.setItem('tf_user', JSON.stringify(user));
    sessionStorage.setItem('tf_access_token', accessToken);
    sessionStorage.setItem('tf_refresh_token', refreshToken);
    set({ user, accessToken, refreshToken });
  },

  setActiveWorkspaceId: (id) => {
    if (id) localStorage.setItem('tf_workspace_id', id);
    else localStorage.removeItem('tf_workspace_id');
    set({ activeWorkspaceId: id });
  },

  setLocale: (locale) => {
    i18n.changeLanguage(locale);
    applyDirectionAndTheme(locale, get().theme);
    set({ locale });
  },

  setTheme: (theme) => {
    applyDirectionAndTheme(get().locale, theme);
    set({ theme });
  },

  clearAuth: () => {
    sessionStorage.removeItem('tf_user');
    sessionStorage.removeItem('tf_access_token');
    sessionStorage.removeItem('tf_refresh_token');
    localStorage.removeItem('tf_workspace_id');
    set({ user: null, accessToken: null, refreshToken: null, activeWorkspaceId: null });
  },
}));
