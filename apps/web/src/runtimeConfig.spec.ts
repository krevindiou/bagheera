import { afterEach, describe, expect, it } from 'vitest';
import { operatorPageUrl } from './runtimeConfig';

describe('operatorPageUrl', () => {
  afterEach(() => {
    delete window.__RUNTIME_CONFIG__;
  });

  it('returns an http(s) URL as given', () => {
    window.__RUNTIME_CONFIG__ = {
      privacyUrl: 'https://example.org/privacy',
      legalUrl: 'http://example.org/legal',
    };
    expect(operatorPageUrl('privacyUrl')).toBe('https://example.org/privacy');
    expect(operatorPageUrl('legalUrl')).toBe('http://example.org/legal');
  });

  it.each([undefined, '', 'javascript:alert(1)', 'not a url', 'ftp://example.org/'])(
    'drops %j',
    (privacyUrl) => {
      window.__RUNTIME_CONFIG__ = { privacyUrl };
      expect(operatorPageUrl('privacyUrl')).toBeUndefined();
    },
  );

  it('is undefined without a runtime config', () => {
    expect(operatorPageUrl('legalUrl')).toBeUndefined();
  });
});
