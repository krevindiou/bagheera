import {
  currencyFractionDigits,
  MONEY_SCALE,
  toMajorUnits,
  type MinorUnits,
} from '@bagheera/money';
import { isoDateIn, MAX_VALUE_DATE, MIN_VALUE_DATE } from '@bagheera/reference-data';
import { i18n } from '../i18n';

// API minor units (a plain `number`: brands don't survive JSON) to a
// decimal, rounded to the currency's decimals when one is given, else at
// full precision (to pre-fill an edit form).
export function toDisplayAmount(minorUnits: number, currency?: string): number {
  return toMajorUnits(
    minorUnits as MinorUnits,
    currency ? currencyFractionDigits(currency) : Math.log10(MONEY_SCALE),
  );
}

// Formatting follows the active i18n locale, read at call time so a
// locale switch re-renders mounted amounts and dates.
function currentLocale(): string {
  return i18n.global.locale.value;
}

// Today's date as the stored `YYYY-MM-DD` string, the default value date of
// a new operation or scheduler: in the member's own time zone when given
// (the same one the API's "today" follows), else the browser's.
export function today(timeZone?: string): string {
  return isoDateIn(timeZone);
}

// Money inputs display the account currency symbol as an input add-on.
export function currencySymbol(currency: string): string {
  try {
    const part = new Intl.NumberFormat(currentLocale(), { style: 'currency', currency })
      .formatToParts(0)
      .find((p) => p.type === 'currency');
    return part?.value ?? currency;
  } catch {
    return currency;
  }
}

// Day, short month name and year, in the locale's own order ("Sep 15, 2026",
// "15 sept. 2026"): a month spelled out can't be misread the way 9/10/2026
// can (September or October?).
const DATE_FORMAT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };

// A stored `YYYY-MM-DD` date, localized.
export function formatDate(date: string): string {
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat(currentLocale(), DATE_FORMAT).format(parsed);
}

// A day's heading in a list: weekday, day and month spelled out ("Wednesday,
// December 16", "mercredi 16 décembre"), and the year when it isn't this one.
export function formatDayLabel(date: string): string {
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  const sameYear = parsed.getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat(currentLocale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(parsed);
}

// The accepted value-date range, localized, for validation messages.
export function valueDateRange(): { min: string; max: string } {
  return { min: formatDate(MIN_VALUE_DATE), max: formatDate(MAX_VALUE_DATE) };
}

// The same, for a full ISO timestamp (e.g. a passkey's `createdAt`):
// renders the calendar date it falls on in the viewer's time zone.
export function formatTimestampDate(timestamp: string): string {
  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) return timestamp;
  return new Intl.DateTimeFormat(currentLocale(), DATE_FORMAT).format(parsed);
}

// A full ISO timestamp as date and time of day in the viewer's time zone
// (e.g. when a session was last active).
export function formatTimestampDateTime(timestamp: string): string {
  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) return timestamp;
  return new Intl.DateTimeFormat(currentLocale(), {
    ...DATE_FORMAT,
    hour: 'numeric',
    minute: '2-digit',
  }).format(parsed);
}

// Chart helpers: charts plot decimal amounts, so series points (rounded to
// the currency's decimals) and axis bounds (unrounded, they're only hints)
// are converted from the API's minor units before they reach Chart.js.
export function toDisplayPoints(
  points: { period: string; value: number }[],
  currency: string,
): { period: string; value: number }[] {
  return points.map((point) => ({
    period: point.period,
    value: toDisplayAmount(point.value, currency),
  }));
}

export function toDisplayBounds(
  bounds: { min: number; max: number } | null | undefined,
): { min: number; max: number } | null {
  return bounds ? { min: toDisplayAmount(bounds.min), max: toDisplayAmount(bounds.max) } : null;
}

// A decimal amount (e.g. from toDisplayAmount) as localized currency.
export function formatDisplayMoney(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat(currentLocale(), { style: 'currency', currency }).format(value);
  } catch {
    // Unknown currency code.
    return `${value.toFixed(2)} ${currency}`;
  }
}

// An API minor-units amount as localized currency.
export function formatMoney(minorUnits: number, currency: string): string {
  return formatDisplayMoney(toDisplayAmount(minorUnits, currency), currency);
}

// A balance: formatMoney with a true minus (U+2212) when negative.
export function formatBalance(minorUnits: number, currency: string): string {
  return formatMoney(minorUnits, currency).replace('-', '\u2212');
}

// An API minor-units amount with its sign shown: "+" when positive, a true
// minus (U+2212) when negative, none on zero.
export function formatSignedMoney(minorUnits: number, currency: string): string {
  const value = toDisplayAmount(minorUnits, currency);
  try {
    return new Intl.NumberFormat(currentLocale(), {
      style: 'currency',
      currency,
      signDisplay: 'exceptZero',
    })
      .format(value)
      .replace('-', '\u2212');
  } catch {
    // Unknown currency code.
    const sign = value > 0 ? '+' : value < 0 ? '\u2212' : '';
    return `${sign}${Math.abs(value).toFixed(2)} ${currency}`;
  }
}

// The decimal separator of a locale ("." for en, "," for fr).
function decimalSeparator(locale: string): string {
  return new Intl.NumberFormat(locale).formatToParts(1.1).find((p) => p.type === 'decimal')!.value;
}

// The amount field's text as its form value: a number once it reads as one
// in the app's locale ("12,50" in French → 12.5), else the text as typed,
// for validation to reject; '' when empty.
export function parseAmountInput(text: string): number | string {
  if (text.trim() === '') return '';
  const cleaned = sanitizeAmount(text, currentLocale());
  return cleaned === undefined ? text : Number(cleaned);
}

// A pasted amount ("1 234,56 €") read once in the app's locale, the paste
// itself cancelled; undefined when it holds no amount.
export function readPastedAmount(event: ClipboardEvent): number | undefined {
  event.preventDefault();
  const cleaned = sanitizeAmount(event.clipboardData?.getData('text') ?? '', currentLocale());
  return cleaned === undefined ? undefined : Number(cleaned);
}

// A form value back as the amount field's text, in the locale's decimal
// separator (12.5 → "12,5" in French).
export function formatAmountInput(value: number | string | undefined): string {
  if (value === undefined || value === '') return '';
  if (typeof value === 'string') return value;
  return String(value).replace('.', decimalSeparator(currentLocale()));
}

// A pasted amount ("€ 1 234,56", "1,234.56", "1'234.50", "-12 EUR") as a
// plain decimal string ("1234.56"), or undefined when the text holds no
// single number (none, several such as a date, or a malformed grouping).
// Two different separators: the last one is the decimal. A single one
// followed by exactly three digits ("1,234") is ambiguous: it groups
// thousands only after 1 to 3 digits not starting with 0, and is otherwise
// the decimal; in between it is the decimal only if it is the locale's own.
// Repeated ("1.234.567") it groups thousands.
export function sanitizeAmount(raw: string, locale: string): string | undefined {
  const tokens = [...raw.matchAll(/[.,]?\d[\d.,'’\s\u00a0\u202f]*/g)];
  if (tokens.length !== 1) return undefined;
  const [token] = tokens;
  // A minus counts only when nothing but a currency symbol sits around it.
  const negative = /^\s*(\p{Sc}\s*)?[-−]\s*(\p{Sc}\s*)?$/u.test(raw.slice(0, token.index));
  const body = token[0].replace(/[^\d.,]/g, '').replace(/[.,]+$/, '');
  const last = Math.max(body.lastIndexOf('.'), body.lastIndexOf(','));
  const sep = body[last];
  const single = body.indexOf(sep) === last;
  const other = body.includes(sep === '.' ? ',' : '.');
  if (last >= 0 && !single && !other && !/^\d{1,3}([.,]\d{3})+$/.test(body)) return undefined;
  const groups = /^[1-9]\d{0,2}$/.test(body.slice(0, last));
  const digitsAfter = body.length - last - 1;
  const isDecimal =
    last >= 0 &&
    (other || (single && (digitsAfter !== 3 || !groups || sep === decimalSeparator(locale))));
  const int = (isDecimal ? body.slice(0, last) : body).replace(/[.,]/g, '') || '0';
  const fraction = isDecimal ? body.slice(last + 1) : '';
  return `${negative ? '-' : ''}${int}${fraction ? `.${fraction}` : ''}`;
}

// `paste` handler for amount inputs. A `type=number` input would drop a
// string such as "1 234,56 €", so the cleaned value is written instead.
export function onAmountPaste(event: ClipboardEvent): void {
  event.preventDefault();
  const cleaned = sanitizeAmount(event.clipboardData?.getData('text') ?? '', currentLocale());
  if (cleaned === undefined) return;
  const input = event.target as HTMLInputElement;
  if (input.readOnly) return;
  input.value = cleaned;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
