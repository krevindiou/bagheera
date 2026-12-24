declare global {
  interface Window {
    // Rendered from the web container's env (docker/Caddyfile); empty in dev.
    __RUNTIME_CONFIG__?: { sentryDsn?: string; privacyUrl?: string; legalUrl?: string };
  }
}

/**
 * An instance operator's own page, from /runtime-config.js. Only an http(s)
 * URL is kept, so a mistyped value can't turn into a `javascript:` link.
 */
export function operatorPageUrl(key: 'privacyUrl' | 'legalUrl'): string | undefined {
  const value = window.__RUNTIME_CONFIG__?.[key];
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}
