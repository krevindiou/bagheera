import { computed, readonly, ref } from 'vue';

type ThemePreference = 'light' | 'dark' | 'system';
type ResolvedTheme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'bagheera.theme';

const PREFERENCES: readonly string[] = ['light', 'dark', 'system'];
// Light until every page is redesigned: an unredesigned page is not checked
// in dark, so nobody lands there without asking for it.
const DEFAULT_PREFERENCE: ThemePreference = 'light';

// Shared app-wide: one preference, one <html>.
const preference = ref<ThemePreference>(DEFAULT_PREFERENCE);
const systemDark = ref(false);
const resolved = computed<ResolvedTheme>(() =>
  preference.value === 'system' ? (systemDark.value ? 'dark' : 'light') : preference.value,
);
let watchingSystem = false;

function applyToDocument() {
  const root = document.documentElement;
  root.dataset.theme = resolved.value;
  // Keeps Bootstrap's own components (still in use) on the same theme.
  root.dataset.bsTheme = resolved.value;
}

function readStoredPreference(): ThemePreference {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return value && PREFERENCES.includes(value) ? (value as ThemePreference) : DEFAULT_PREFERENCE;
  } catch {
    // Blocked storage.
    return DEFAULT_PREFERENCE;
  }
}

function watchSystem() {
  if (watchingSystem || typeof matchMedia !== 'function') return;
  watchingSystem = true;
  const query = matchMedia('(prefers-color-scheme: dark)');
  systemDark.value = query.matches;
  query.addEventListener('change', (event) => {
    systemDark.value = event.matches;
    applyToDocument();
  });
}

/** Sets <html data-theme> from the stored preference; call once before mounting. */
export function applyStoredTheme(): void {
  watchSystem();
  preference.value = readStoredPreference();
  applyToDocument();
}

/** The member's theme choice on this browser, and the theme it resolves to. */
export function useTheme() {
  function setPreference(next: ThemePreference) {
    watchSystem();
    preference.value = next;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Storage blocked — the choice just won't survive a reload.
    }
    applyToDocument();
  }

  return { preference: readonly(preference), resolved, setPreference };
}
