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
