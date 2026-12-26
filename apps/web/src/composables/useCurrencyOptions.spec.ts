import { afterEach, describe, expect, it, vi } from 'vitest';
import { COUNTRY_CODES } from '@bagheera/reference-data';
import { getCurrencyOptions, getGuessedCurrency } from './useCurrencyOptions';

describe('getCurrencyOptions', () => {
  it('resolves a display name for a known code', () => {
    expect(getCurrencyOptions()).toContainEqual({ code: 'USD', name: 'US Dollar' });
  });

  it('sorts options alphabetically by name', () => {
    const names = getCurrencyOptions().map((o) => o.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });
});

describe('getGuessedCurrency', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("guesses the primary currency for the browser locale's region", () => {
    vi.stubGlobal('navigator', { language: 'en-US' });
    expect(getGuessedCurrency(getCurrencyOptions())).toBe('USD');
  });

  it("returns an empty string when the guess isn't among the offered options", () => {
    vi.stubGlobal('navigator', { language: 'en-US' });
    expect(getGuessedCurrency([{ code: 'EUR', name: 'Euro' }])).toBe('');
  });

  it("prefers the member's country over the browser locale", () => {
    vi.stubGlobal('navigator', { language: 'en-US' });
    expect(getGuessedCurrency(getCurrencyOptions(), 'FR')).toBe('EUR');
  });

  it("falls back to the browser locale when the member's currency isn't offered", () => {
    vi.stubGlobal('navigator', { language: 'en-US' });
    expect(getGuessedCurrency([{ code: 'USD', name: 'US Dollar' }], 'FR')).toBe('USD');
  });

  it("falls back to the browser locale when the member's country isn't mapped", () => {
    vi.stubGlobal('navigator', { language: 'en-US' });
    expect(getGuessedCurrency(getCurrencyOptions(), 'ZZ')).toBe('USD');
  });

  it("returns an empty string when the browser locale can't be parsed", () => {
    vi.stubGlobal('navigator', { language: '' });
    expect(getGuessedCurrency(getCurrencyOptions())).toBe('');
  });
});

describe('getGuessedCurrency for each sign-up country', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // Antarctica has no currency of its own.
  it.each(COUNTRY_CODES.filter((code) => code !== 'AQ'))('guesses a currency for %s', (code) => {
    vi.stubGlobal('navigator', { language: '' });
    expect(getGuessedCurrency(getCurrencyOptions(), code)).not.toBe('');
  });
});
