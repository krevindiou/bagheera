import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../i18n';
import {
  currencySymbol,
  formatDate,
  formatDayLabel,
  formatDisplayMoney,
  formatMoney,
  formatAmountInput,
  formatBalance,
  formatSignedMoney,
  formatTimestampDate,
  formatTimestampDateTime,
  onAmountPaste,
  parseAmountInput,
  sanitizeAmount,
  toDisplayAmount,
  today,
  valueDateRange,
} from './money';

describe('toDisplayAmount', () => {
  it('converts a stored minor-units integer to a major-unit decimal', () => {
    expect(toDisplayAmount(123456, 'USD')).toBe(12.35);
    expect(toDisplayAmount(0, 'USD')).toBe(0);
    expect(toDisplayAmount(-50000, 'USD')).toBe(-5);
  });

  it("rounds to the currency's own number of decimals", () => {
    expect(toDisplayAmount(123456, 'JPY')).toBe(12);
    expect(toDisplayAmount(123456, 'KWD')).toBe(12.346);
  });

  it('keeps full precision when no currency is given', () => {
    expect(toDisplayAmount(123456)).toBe(12.3456);
  });
});

describe('currencySymbol', () => {
  it('returns the symbol for a known ISO currency code', () => {
    expect(currencySymbol('USD')).toBe('$');
    expect(currencySymbol('EUR')).toBe('€');
  });

  it("falls back to the raw code when Intl can't resolve a currency", () => {
    expect(currencySymbol('NOTACODE')).toBe('NOTACODE');
  });

  it('falls back to the raw code when Intl succeeds but reports no currency part', () => {
    // Intl.NumberFormat is called with `new` in currencySymbol()'s real
    // implementation — a mock replacement has to stay constructor-compatible
    // (a plain arrow function isn't; vitest warns about exactly this).
    const spy = vi.spyOn(Intl, 'NumberFormat').mockImplementation(function () {
      return {
        formatToParts: () => [{ type: 'integer', value: '0' }],
      } as unknown as Intl.NumberFormat;
    });
    expect(currencySymbol('USD')).toBe('USD');
    spy.mockRestore();
  });
});

describe('parseAmountInput / formatAmountInput', () => {
  afterEach(async () => {
    await setLocale('en');
  });

  it("reads and writes the amount in the locale's decimal separator", async () => {
    await setLocale('fr');
    expect(parseAmountInput('12,50')).toBe(12.5);
    expect(formatAmountInput(12.5)).toBe('12,5');
  });

  it('keeps empty and unreadable text as is, for validation to reject', () => {
    expect(parseAmountInput('  ')).toBe('');
    expect(parseAmountInput('abc')).toBe('abc');
    expect(formatAmountInput(undefined)).toBe('');
    expect(formatAmountInput('')).toBe('');
    expect(formatAmountInput('abc')).toBe('abc');
  });
});

describe('formatDayLabel', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 1));
  });
  afterEach(async () => {
    vi.useRealTimers();
    await setLocale('en');
  });

  it('spells the weekday, day and month out, in the active locale', async () => {
    expect(formatDayLabel('2026-12-16')).toBe('Wednesday, December 16');
    await setLocale('fr');
    expect(formatDayLabel('2026-12-16')).toBe('mercredi 16 décembre');
  });

  it("adds the year when it isn't the current one", () => {
    expect(formatDayLabel('2025-12-16')).toBe('Tuesday, December 16, 2025');
  });

  it("returns the raw string when it doesn't parse as a date", () => {
    expect(formatDayLabel('not-a-date')).toBe('not-a-date');
  });
});

describe('formatDate', () => {
  afterEach(async () => {
    await setLocale('en');
  });

  it('formats a stored YYYY-MM-DD date in the active locale, with a short month name', () => {
    expect(formatDate('2026-01-15')).toBe('Jan 15, 2026');
    expect(formatDate('2026-09-05')).toBe('Sep 5, 2026');
  });

  it("puts the day, month and year in the locale's own order", async () => {
    await setLocale('fr');
    expect(formatDate('2026-01-15')).toBe('15 janv. 2026');
    expect(formatDate('2026-09-05')).toBe('5 sept. 2026');
  });

  it("returns the raw string when it doesn't parse as a date", () => {
    expect(formatDate('not-a-date')).toBe('not-a-date');
  });
});

describe('valueDateRange', () => {
  it('formats the accepted value-date bounds in the active locale', () => {
    expect(valueDateRange()).toEqual({ min: 'Jan 1, 1900', max: 'Dec 31, 2100' });
  });
});

describe('formatTimestampDate', () => {
  afterEach(async () => {
    await setLocale('en');
  });

  it('formats an ISO timestamp as its date in the active locale', () => {
    expect(formatTimestampDate('2026-01-15T12:00:00.000Z')).toBe('Jan 15, 2026');
  });

  it('follows the in-app locale rather than the browser language', async () => {
    await setLocale('fr');
    expect(formatTimestampDate('2026-01-15T12:00:00.000Z')).toBe('15 janv. 2026');
  });

  it("returns the raw string when it doesn't parse as a date", () => {
    expect(formatTimestampDate('not-a-date')).toBe('not-a-date');
  });
});

// The hour depends on the machine's time zone; only its shape is pinned.
describe('formatTimestampDateTime', () => {
  afterEach(async () => {
    await setLocale('en');
  });

  it('formats an ISO timestamp as date and time of day in the active locale', () => {
    expect(formatTimestampDateTime('2026-01-15T12:00:00.000Z')).toMatch(
      /^Jan 1[45], 2026, \d{1,2}:00\s(AM|PM)$/,
    );
  });

  it('follows the in-app locale', async () => {
    await setLocale('fr');
    expect(formatTimestampDateTime('2026-01-15T12:00:00.000Z')).toMatch(
      /^1[45] janv\. 2026(,| à) \d{2}:00$/,
    );
  });

  it("returns the raw string when it doesn't parse as a date", () => {
    expect(formatTimestampDateTime('not-a-date')).toBe('not-a-date');
  });
});

describe('formatMoney', () => {
  it('formats a stored minor-units amount as localized currency', () => {
    expect(formatMoney(123456, 'USD')).toBe('$12.35');
  });

  it('formats a 3-decimal currency with all its decimals', () => {
    expect(formatMoney(123456, 'KWD')).toMatch(/12\.346/);
  });

  it('formats an already-converted decimal amount with formatDisplayMoney', () => {
    expect(formatDisplayMoney(12.35, 'USD')).toBe('$12.35');
  });

  it('falls back to a plain decimal string for an unknown currency', () => {
    expect(formatMoney(123456, 'NOTACODE')).toBe('12.35 NOTACODE');
  });
});

describe('today', () => {
  it("returns today's date as a stored YYYY-MM-DD string", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-24T10:30:00Z'));

    expect(today()).toBe('2026-09-24');

    vi.useRealTimers();
  });

  it('follows the local calendar day, not UTC', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1, 0, 30));

    expect(today()).toBe('2026-01-01');

    vi.useRealTimers();
  });

  it('follows the given time zone over the browser one', () => {
    vi.useFakeTimers();
    // 23:30 UTC on 31 Dec is already 1 Jan in Paris, still 31 Dec in New York.
    vi.setSystemTime(new Date('2025-12-31T23:30:00Z'));

    expect(today('Europe/Paris')).toBe('2026-01-01');
    expect(today('America/New_York')).toBe('2025-12-31');

    vi.useRealTimers();
  });
});

describe('sanitizeAmount', () => {
  it.each([
    ['1 234,56 €', '1234.56'],
    ['$1,234.56', '1234.56'],
    ["CHF 1'234.50", '1234.50'],
    ['1.234,56', '1234.56'],
    ['1.234.567', '1234567'],
    ['12', '12'],
    ['.5', '0.5'],
    ['12,5.', '12.5'],
    ['-12,50 EUR', '-12.50'],
    ['−€ 12.50', '-12.50'],
    ['Total : 42', '42'],
    ['Total - 42', '42'],
    ['0,123', '0.123'],
    ['1234,567', '1234.567'],
    ['0.123', '0.123'],
  ])('cleans %j to %j', (raw, expected) => {
    expect(sanitizeAmount(raw, 'en')).toBe(expected);
  });

  it('reads a lone separator before three digits as the locale decimal or a grouping', () => {
    expect(sanitizeAmount('1,234', 'en')).toBe('1234');
    expect(sanitizeAmount('1,234', 'fr')).toBe('1.234');
    expect(sanitizeAmount('1.234', 'en')).toBe('1.234');
    expect(sanitizeAmount('1.234', 'fr')).toBe('1234');
  });

  it('returns undefined when there is no digit', () => {
    expect(sanitizeAmount('abc €', 'en')).toBeUndefined();
    expect(sanitizeAmount('', 'en')).toBeUndefined();
  });

  it('returns undefined for several numbers or a malformed grouping', () => {
    expect(sanitizeAmount('Invoice 2024 total 42,50 EUR', 'en')).toBeUndefined();
    expect(sanitizeAmount('12 EUR on 2024-01-05', 'en')).toBeUndefined();
    expect(sanitizeAmount('1e5', 'en')).toBeUndefined();
    expect(sanitizeAmount('1,234,5', 'en')).toBeUndefined();
    expect(sanitizeAmount('12.01.2024', 'en')).toBeUndefined();
  });
});

describe('onAmountPaste', () => {
  function paste(text: string) {
    const input = document.createElement('input');
    const onInput = vi.fn();
    input.addEventListener('input', onInput);
    const event = new Event('paste', { cancelable: true }) as ClipboardEvent;
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } });
    Object.defineProperty(event, 'target', { value: input });
    onAmountPaste(event);
    return { input, onInput, event };
  }

  it('writes the cleaned amount and notifies the input listeners', () => {
    const { input, onInput, event } = paste('1 234,56 €');

    expect(event.defaultPrevented).toBe(true);
    expect(input.value).toBe('1234.56');
    expect(onInput).toHaveBeenCalledOnce();
  });

  it('leaves a read-only field alone', () => {
    const input = document.createElement('input');
    input.readOnly = true;
    const event = new Event('paste', { cancelable: true }) as ClipboardEvent;
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => '12' } });
    Object.defineProperty(event, 'target', { value: input });
    onAmountPaste(event);

    expect(input.value).toBe('');
  });

  it('leaves the field alone when the paste holds no digit', () => {
    const { input, onInput, event } = paste('abc');

    expect(event.defaultPrevented).toBe(true);
    expect(input.value).toBe('');
    expect(onInput).not.toHaveBeenCalled();
  });
});

describe('formatSignedMoney', () => {
  it('signs an amount: plus, true minus, nothing on zero', async () => {
    await setLocale('en');
    expect(formatSignedMoney(12_049_000, 'EUR')).toBe('+€1,204.90');
    expect(formatSignedMoney(-1_200_000, 'EUR')).toBe('\u2212€120.00');
    expect(formatSignedMoney(0, 'EUR')).toBe('€0.00');
  });

  it('signs an amount in a currency Intl does not know', async () => {
    await setLocale('en');
    expect(formatSignedMoney(50_000, 'ZZZZ')).toBe('+5.00 ZZZZ');
    expect(formatSignedMoney(-50_000, 'ZZZZ')).toBe('\u22125.00 ZZZZ');
    expect(formatSignedMoney(0, 'ZZZZ')).toBe('0.00 ZZZZ');
  });
});

describe('formatBalance', () => {
  it('writes a negative balance with a true minus, a positive one unsigned', async () => {
    await setLocale('en');
    expect(formatBalance(-1_200_000, 'EUR')).toBe('\u2212€120.00');
    expect(formatBalance(1_200_000, 'EUR')).toBe('€120.00');
  });
});
