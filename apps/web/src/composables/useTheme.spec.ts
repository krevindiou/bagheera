import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (event: { matches: boolean }) => void;

// A prefers-color-scheme: dark query whose answer a test can flip.
function stubDarkQuery(matches: boolean) {
  const listeners: Listener[] = [];
  const query = {
    matches,
    addEventListener: (_type: string, listener: Listener) => listeners.push(listener),
    removeEventListener: () => {},
  };
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => query),
  );
  return (next: boolean) => {
    query.matches = next;
    listeners.forEach((listener) => listener({ matches: next }));
  };
}

// Fresh module state per test: the preference is shared app-wide.
async function loadTheme() {
  vi.resetModules();
  return import('./useTheme');
}

const html = document.documentElement;

describe('useTheme', () => {
  beforeEach(() => {
    localStorage.clear();
    delete html.dataset.theme;
    delete html.dataset.bsTheme;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('stays light with nothing stored, even when the system is dark', async () => {
    stubDarkQuery(true);
    const { applyStoredTheme } = await loadTheme();
    applyStoredTheme();
    expect(html.dataset.theme).toBe('light');
    expect(html.dataset.bsTheme).toBe('light');
  });

  it('applies a stored dark preference', async () => {
    stubDarkQuery(false);
    localStorage.setItem('bagheera.theme', 'dark');
    const { applyStoredTheme } = await loadTheme();
    applyStoredTheme();
    expect(html.dataset.theme).toBe('dark');
    expect(html.dataset.bsTheme).toBe('dark');
  });

  it('falls back to light on an unknown stored value', async () => {
    stubDarkQuery(true);
    localStorage.setItem('bagheera.theme', 'nonsense');
    const { applyStoredTheme } = await loadTheme();
    applyStoredTheme();
    expect(html.dataset.theme).toBe('light');
  });

  it('follows the system when the preference is system', async () => {
    const setSystemDark = stubDarkQuery(true);
    const { applyStoredTheme, useTheme } = await loadTheme();
    applyStoredTheme();
    const { resolved, setPreference } = useTheme();
    setPreference('system');
    expect(resolved.value).toBe('dark');
    expect(localStorage.getItem('bagheera.theme')).toBe('system');
    setSystemDark(false);
    expect(resolved.value).toBe('light');
    expect(html.dataset.theme).toBe('light');
  });

  it('still switches when storage is blocked', async () => {
    stubDarkQuery(false);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    const { applyStoredTheme, useTheme } = await loadTheme();
    applyStoredTheme();
    const { resolved, setPreference } = useTheme();
    setPreference('dark');
    expect(resolved.value).toBe('dark');
    expect(html.dataset.theme).toBe('dark');
  });
});
