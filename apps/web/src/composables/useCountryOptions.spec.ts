import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCountryOptions, getDefaultCountry } from './useCountryOptions';

describe('getCountryOptions', () => {
  it('resolves a display name for a known code', () => {
    expect(getCountryOptions()).toContainEqual({ code: 'US', name: 'United States' });
  });

  it('sorts options alphabetically by name', () => {
    const names = getCountryOptions().map((o) => o.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });
});

describe('getDefaultCountry', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('picks the country of the time zone first', () => {
    vi.stubGlobal('navigator', { language: 'en-US' });
    expect(getDefaultCountry(getCountryOptions(), 'Europe/Paris', 'en')).toBe('FR');
  });

  it("falls back to the app locale's country for a zone no country lists", () => {
    vi.stubGlobal('navigator', { language: 'en-US' });
    expect(getDefaultCountry(getCountryOptions(), 'UTC', 'fr')).toBe('FR');
  });

  it('falls back to the browser region when neither the zone nor the locale is offered', () => {
    vi.stubGlobal('navigator', { language: 'de-DE' });
    const options = [
      { code: 'DE', name: 'Germany' },
      { code: 'JP', name: 'Japan' },
    ];
    expect(getDefaultCountry(options, 'Europe/Paris', 'fr')).toBe('DE');
  });

  it("skips the zone where this browser can't list a country's zones", () => {
    vi.spyOn(Intl.Locale.prototype, 'getTimeZones').mockReturnValue(undefined);
    vi.stubGlobal('navigator', { language: 'en-US' });
    expect(getDefaultCountry(getCountryOptions(), 'Asia/Tokyo', 'fr')).toBe('FR');
  });

  it("checks the locale's and the browser's countries before scanning every country", () => {
    const lookups = vi.spyOn(Intl.Locale.prototype, 'getTimeZones');
    vi.stubGlobal('navigator', { language: 'en-US' });
    expect(getDefaultCountry(getCountryOptions(), 'America/New_York', 'en')).toBe('US');
    expect(lookups).toHaveBeenCalledTimes(1);
  });

  it('falls back to US when nothing gives an offered country', () => {
    vi.stubGlobal('navigator', { language: '' });
    expect(getDefaultCountry([{ code: 'US', name: 'United States' }], 'Europe/Paris', 'fr')).toBe(
      'US',
    );
  });
});
