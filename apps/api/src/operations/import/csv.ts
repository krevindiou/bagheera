import type { CsvDateFormat, CsvDecimalMark, CsvDelimiter } from '@bagheera/reference-data';
import { OfxFormatError, OfxLimitError, type OfxRow, type OfxStatement } from './ofx.js';

// Which cells of a row hold its date, label and signed amount (0-based), and
// how to read them. A CSV names no currency, so the account's is given.
export interface CsvMapping {
  dateColumn: number;
  labelColumn: number;
  amountColumn: number;
  delimiter: CsvDelimiter;
  hasHeader: boolean;
  dateFormat: CsvDateFormat;
  decimalMark: CsvDecimalMark;
}

// A trailing time part is left out.
const DATES: Record<CsvDateFormat, RegExp> = {
  'YYYY-MM-DD': /^(?<y>\d{4})[-/.](?<m>\d{1,2})[-/.](?<d>\d{1,2})(?:[T\s].*)?$/,
  'DD/MM/YYYY': /^(?<d>\d{1,2})[-/.](?<m>\d{1,2})[-/.](?<y>\d{4})(?:[T\s].*)?$/,
  'MM/DD/YYYY': /^(?<m>\d{1,2})[-/.](?<d>\d{1,2})[-/.](?<y>\d{4})(?:[T\s].*)?$/,
};
// The whole part, plain or in groups of three split by the other mark, a space
// or an apostrophe; then the decimals.
const AMOUNTS: Record<CsvDecimalMark, RegExp> = {
  '.': /^([+-]?)\s*(\d{1,3}(?:[,\s']\d{3})+|\d+)(?:\.(\d+))?$/,
  ',': /^([+-]?)\s*(\d{1,3}(?:[.\s']\d{3})+|\d+)(?:,(\d+))?$/,
};

function decode(buffer: Buffer): string {
  let text: string;
  // UTF-8 (its BOM dropped) unless the bytes say otherwise, then Windows-1252,
  // as for an OFX file that declares no character set.
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    text = new TextDecoder('windows-1252').decode(buffer);
  }
  if (text.includes('\u0000')) throw new OfxFormatError('The file holds a NUL character.');
  return text;
}

// RFC 4180: a quoted cell may hold the delimiter, a line break and doubled
// quotes. Lines end with CRLF, LF or CR.
function* records(text: string, delimiter: string): Generator<string[]> {
  // Never more characters than the file has bytes (IMPORT_LIMITS.MAX_FILE_BYTES,
  // which csv.spec.ts keeps this literal equal to): checked here, against a
  // literal, so the loop below is visibly bounded.
  if (text.length > 5_242_880) throw new OfxFormatError('The file is too large.');
  let record: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (char === '"' && cell === '') {
      quoted = true;
    } else if (char === delimiter) {
      record.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      record.push(cell);
      yield record;
      record = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  if (quoted) throw new OfxFormatError('A quoted cell is never closed.');
  if (cell !== '' || record.length > 0) yield [...record, cell];
}

// A cell that does not fit is passed on as written, for the row to be refused.
function dateOf(text: string, format: CsvDateFormat): string {
  const parts = DATES[format].exec(text)?.groups;
  return parts ? `${parts.y}${parts.m.padStart(2, '0')}${parts.d.padStart(2, '0')}` : text;
}

function amountOf(text: string, decimalMark: CsvDecimalMark): string {
  const match = AMOUNTS[decimalMark].exec(text);
  if (!match) return text;
  const [, sign, whole, decimals] = match;
  return `${sign}${whole.replace(/\D/g, '')}${decimals === undefined ? '' : `.${decimals}`}`;
}

function cellOf(record: string[], column: number): string | null {
  const text = record[column]?.trim();
  return text ? text : null;
}

// Reads a CSV statement into the rows an OFX file gives, so the rest of the
// import reads both alike.
export function parseCsv(
  buffer: Buffer,
  mapping: CsvMapping,
  options: { maxRows: number; currency: string },
): OfxStatement {
  const columns = Math.max(mapping.dateColumn, mapping.labelColumn, mapping.amountColumn) + 1;
  const rows: OfxRow[] = [];
  let header = mapping.hasHeader;
  for (const record of records(decode(buffer), mapping.delimiter)) {
    if (record.every((cell) => cell.trim() === '')) continue;
    if (header) {
      // Columns the header does not have: the mapping is not of this file.
      if (record.length < columns) throw new OfxFormatError('The columns do not fit the file.');
      header = false;
      continue;
    }
    if (rows.length >= options.maxRows) throw new OfxLimitError('Too many rows.');
    const date = cellOf(record, mapping.dateColumn);
    const amount = cellOf(record, mapping.amountColumn);
    rows.push({
      date: date && dateOf(date, mapping.dateFormat),
      amount: amount && amountOf(amount, mapping.decimalMark),
      type: null,
      name: (record[mapping.labelColumn] ?? '').replace(/\s+/g, ' ').trim(),
      memo: '',
      reference: null,
    });
  }
  return { kind: 'bank', currency: options.currency, rows, closing: null, accountRef: null };
}
