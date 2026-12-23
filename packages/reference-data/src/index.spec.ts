import { describe, expect, it } from 'vitest';
import {
  BUSINESS_ERROR_CODES,
  COUNTRY_CODES,
  DEFAULT_LOCALE,
  BANK_LOGO,
  FIELD_LIMITS,
  isoDateIn,
  isValueDate,
  MAX_VALUE_DATE,
  MIN_VALUE_DATE,
  isBankLogo,
  PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
  PAYMENT_METHOD_ID,
  REPORT_BREAKDOWN_LIMIT,
  REPORT_BREAKDOWNS,
  REPORT_DISPLAYS,
  REPORT_MEASURES,
  REPORT_PERIODS,
  REPORT_RANGES,
  SUPPORTED_LOCALES,
  TRANSFER_PAYMENT_METHOD_IDS,
} from './index.js';

describe('PAYMENT_METHOD_ID', () => {
  it('has a distinct id for every payment method', () => {
    const ids = Object.values(PAYMENT_METHOD_ID);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('TRANSFER_PAYMENT_METHOD_IDS', () => {
  it('is exactly the transfer debit/credit ids', () => {
    expect(TRANSFER_PAYMENT_METHOD_IDS).toEqual([
      PAYMENT_METHOD_ID.TRANSFER_DEBIT,
      PAYMENT_METHOD_ID.TRANSFER_CREDIT,
    ]);
  });
});

describe('BUSINESS_ERROR_CODES', () => {
  it('holds distinct, non-empty codes', () => {
    expect(new Set(BUSINESS_ERROR_CODES).size).toBe(BUSINESS_ERROR_CODES.length);
    expect(BUSINESS_ERROR_CODES.every((code) => code.length > 0)).toBe(true);
  });
});

describe('reference-data report lists', () => {
  it('holds the report model values', () => {
    expect(REPORT_MEASURES).toEqual(['expense', 'income', 'net']);
    expect(REPORT_DISPLAYS).toEqual(['periodic', 'cumulative', 'breakdown', 'total']);
    expect(REPORT_PERIODS).toEqual(['month', 'quarter', 'year']);
    expect(REPORT_BREAKDOWNS).toEqual([
      'parent_category',
      'category',
      'third_party',
      'payment_method',
      'account',
    ]);
    expect(REPORT_RANGES).toEqual([
      'last_3_months',
      'last_12_months',
      'current_year',
      'previous_year',
      'all_time',
      'custom',
    ]);
  });

  it('defaults the breakdown limit within its bounds', () => {
    const { DEFAULT, MIN, MAX } = REPORT_BREAKDOWN_LIMIT;
    expect(DEFAULT).toBeGreaterThanOrEqual(MIN);
    expect(DEFAULT).toBeLessThanOrEqual(MAX);
  });
});

describe('DEFAULT_LOCALE', () => {
  it('is one of SUPPORTED_LOCALES', () => {
    expect(SUPPORTED_LOCALES).toContain(DEFAULT_LOCALE);
  });
});

describe('COUNTRY_CODES', () => {
  it('holds distinct two-letter uppercase codes', () => {
    expect(new Set(COUNTRY_CODES).size).toBe(COUNTRY_CODES.length);
    expect(COUNTRY_CODES.every((code) => /^[A-Z]{2}$/.test(code))).toBe(true);
  });
});

describe('FIELD_LIMITS', () => {
  it('holds positive integer caps', () => {
    for (const limit of Object.values(FIELD_LIMITS)) {
      expect(Number.isInteger(limit) && limit > 0).toBe(true);
    }
  });
});

describe('PAGE_SIZE', () => {
  it('is a positive integer', () => {
    expect(Number.isInteger(PAGE_SIZE) && PAGE_SIZE > 0).toBe(true);
  });

  it('is the smallest of the pickable sizes', () => {
    expect(PAGE_SIZE).toBe(Math.min(...PAGE_SIZE_OPTIONS));
  });
});

describe('isValueDate', () => {
  it.each([MIN_VALUE_DATE, MAX_VALUE_DATE, '2026-01-31', '2024-02-29', '2000-02-29'])(
    'accepts %s',
    (date) => {
      expect(isValueDate(date)).toBe(true);
    },
  );

  // Dates that would make a chart walk a million periods.
  it.each(['0001-01-01', '1899-12-31', '2101-01-01', '9999-12-31'])(
    'rejects %s, outside the accepted range',
    (date) => {
      expect(isValueDate(date)).toBe(false);
    },
  );

  it.each(['2024-02-30', '2023-02-29', '1900-02-29', '2026-04-31', '2026-13-01', '2026-00-10'])(
    'rejects %s, which is not a real calendar day',
    (date) => {
      expect(isValueDate(date)).toBe(false);
    },
  );

  // Other ISO 8601 shapes, which `date` columns and web date inputs never
  // produce.
  it.each(['2026-01-01T00:00:00Z', '2026-W01-1', '2026-001', '+2026-01-01', '2026-1-1', ''])(
    'rejects %s, which is not a plain YYYY-MM-DD date',
    (date) => {
      expect(isValueDate(date)).toBe(false);
    },
  );

  it.each([undefined, null, 20260101, new Date('2026-01-01')])('rejects non-string %p', (value) => {
    expect(isValueDate(value)).toBe(false);
  });
});

describe('isoDateIn', () => {
  // 23:30 UTC on Jan 1 is already Jan 2 in Paris and still Jan 1 in New York.
  const lateEvening = new Date('2026-01-01T23:30:00Z');

  it.each([
    ['UTC', '2026-01-01'],
    ['Europe/Paris', '2026-01-02'],
    ['America/New_York', '2026-01-01'],
  ])('reads the calendar day in %s', (timeZone, expected) => {
    expect(isoDateIn(timeZone, lateEvening)).toBe(expected);
  });
});

describe('isBankLogo', () => {
  const uri = (mime: string, bytes: string) => `data:${mime};base64,${btoa(bytes)}`;
  const webp = 'RIFF\u0000\u0000\u0000\u0000WEBPVP8 ';
  const png = '\x89PNG\r\n\x1a\n';

  it('accepts a WebP or PNG data URI', () => {
    expect(isBankLogo(uri('image/webp', webp))).toBe(true);
    expect(isBankLogo(uri('image/png', png))).toBe(true);
  });

  it('refuses a non-string, another type or a mime that contradicts the bytes', () => {
    expect(isBankLogo(null)).toBe(false);
    expect(isBankLogo(uri('image/jpeg', webp))).toBe(false);
    expect(isBankLogo(uri('image/svg+xml', '<svg/>'))).toBe(false);
    expect(isBankLogo(uri('image/png', webp))).toBe(false);
    expect(isBankLogo(uri('image/webp', png))).toBe(false);
  });

  it('refuses invalid base64 or a missing prefix', () => {
    expect(isBankLogo('data:image/png;base64,!!!')).toBe(false);
    expect(isBankLogo('data:image/png;base64,A')).toBe(false);
    expect(isBankLogo(btoa(png))).toBe(false);
  });

  it('caps the decoded size', () => {
    expect(isBankLogo(uri('image/png', png + 'a'.repeat(BANK_LOGO.MAX_BYTES - png.length)))).toBe(
      true,
    );
    expect(isBankLogo(uri('image/png', png + 'a'.repeat(BANK_LOGO.MAX_BYTES)))).toBe(false);
  });
});
