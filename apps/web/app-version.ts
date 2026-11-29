import type { Plugin } from 'vite';

export function parseAppVersion(packageJson: string): string {
  const { version } = JSON.parse(packageJson) as { version?: unknown };
  if (typeof version !== 'string' || version.trim() === '') {
    throw new Error('package.json has no version');
  }
  return version;
}

/** Names the running version in the page source, and nowhere on screen. */
export function appVersionPlugin(version: string): Plugin {
  return {
    name: 'app-version',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { name: 'version', content: version }, injectTo: 'head' },
    ],
  };
}
