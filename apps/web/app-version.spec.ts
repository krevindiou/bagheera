import { describe, expect, it } from 'vitest';
import { appVersionPlugin, parseAppVersion } from './app-version.ts';

describe('parseAppVersion', () => {
  it.each(['3.0.0', '3.1.0-rc.1'])('returns %s as written', (version) => {
    expect(parseAppVersion(JSON.stringify({ version }))).toBe(version);
  });

  it.each([
    ['no version', {}],
    ['an empty one', { version: '' }],
    ['a blank one', { version: '  ' }],
    ['a number', { version: 3 }],
  ])('throws on %s', (_label, packageJson) => {
    expect(() => parseAppVersion(JSON.stringify(packageJson))).toThrow(
      'package.json has no version',
    );
  });
});

describe('appVersionPlugin', () => {
  it('adds a version meta tag to the page head', () => {
    const transform = appVersionPlugin('3.1.0').transformIndexHtml as () => unknown;

    expect(transform()).toEqual([
      { tag: 'meta', attrs: { name: 'version', content: '3.1.0' }, injectTo: 'head' },
    ]);
  });
});
