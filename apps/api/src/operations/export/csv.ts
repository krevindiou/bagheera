import { currencyFractionDigits, MONEY_SCALE, type MinorUnits } from '../../common/money.js';

const SCALE_DECIMALS = Math.log10(MONEY_SCALE);

// A spreadsheet runs a cell starting with one of these as a formula
// (OWASP "CSV injection"): text cells get a leading apostrophe instead.
const FORMULA_START = /^[=+\-@\t\r]/;

/** One RFC 4180 field: quoted when it holds a separator, quote or line break. */
function quote(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/** A member-entered text field, defused against formula injection. */
export function textCell(value: string): string {
  return quote(FORMULA_START.test(value) ? `'${value}` : value);
}

/** A cell the export itself writes (a number, a date, a boolean): never defused. */
export function rawCell(value: string): string {
  return quote(value);
}

export function csvRow(cells: string[]): string {
  return `${cells.join(',')}\r\n`;
}

/**
 * An amount as a plain decimal, lossless: every stored decimal is kept, but
 * never fewer than the currency has (12.50 EUR, 12.3456 EUR, 1250 JPY).
 * Integer arithmetic only, so no float ever rounds it.
 */
export function formatAmount(value: MinorUnits, currency: string): string {
  const abs = Math.abs(value);
  const units = Math.floor(abs / MONEY_SCALE);
  const minDecimals = Math.min(currencyFractionDigits(currency), SCALE_DECIMALS);
  let decimals = String(abs % MONEY_SCALE).padStart(SCALE_DECIMALS, '0');
  while (decimals.length > minDecimals && decimals.endsWith('0')) {
    decimals = decimals.slice(0, -1);
  }
  const sign = value < 0 ? '-' : '';
  return decimals ? `${sign}${units}.${decimals}` : `${sign}${units}`;
}
