import {
  CSV_DATE_FORMATS,
  CSV_DECIMAL_MARKS,
  CSV_DELIMITERS,
  CSV_MAX_COLUMNS,
  type CsvDateFormat,
  type CsvDecimalMark,
  type CsvDelimiter,
} from '@bagheera/reference-data';

// Which cells hold a row's date, label and signed amount (0-based), and how
// the file is read; the API reads the whole file with it.
export interface CsvMapping {
  dateColumn: number;
  labelColumn: number;
  amountColumn: number;
  delimiter: CsvDelimiter;
  hasHeader: boolean;
  dateFormat: CsvDateFormat;
  decimalMark: CsvDecimalMark;
}

export function isCsvFile(file: File): boolean {
  return file.type === 'text/csv' || /\.csv$/i.test(file.name);
}

// Enough of the file for a few rows; a character cut at the end only spoils
// the last line, never shown.
export const SAMPLE_BYTES = 64 * 1024;

// UTF-8, else Windows-1252, as the API decodes; `stream` tolerates a character
// cut at the end of the sample, which must not look like another encoding.
export function decodeSample(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: true });
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

// The first records of the text, read as the API reads them (RFC 4180 quotes,
// blank lines skipped); a quote left open ends the sample.
export function sampleRecords(text: string, delimiter: string, max: number): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let cell = '';
  let quoted = false;
  const end = () => {
    record.push(cell);
    if (record.some((c) => c.trim() !== '')) records.push(record);
    record = [];
    cell = '';
  };
  const body = text.startsWith('\uFEFF') ? text.slice(1) : text;
  for (let i = 0; i < body.length && records.length < max; i++) {
    const char = body[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (body[i + 1] === '"') cell += body[++i];
      else quoted = false;
    } else if (char === '"' && cell === '') quoted = true;
    else if (char === delimiter) {
      record.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && body[i + 1] === '\n') i++;
      end();
    } else cell += char;
  }
  if (!quoted && records.length < max && (cell !== '' || record.length > 0)) end();
  return records;
}

// The delimiter the first line uses most; a comma when it holds none.
export function guessDelimiter(text: string): CsvDelimiter {
  const line = text.split(/\r\n|\n|\r/, 1)[0] ?? '';
  const count = (d: string) => line.split(d).length;
  return [...CSV_DELIMITERS].sort((a, b) => count(b) - count(a))[0] ?? ',';
}

// A first guess the Member checks: the first cell that looks like a date, ISO
// when it says so and the day first otherwise, and a comma for decimals in
// semicolon files (as in most of Europe).
export function defaultMapping(text: string): CsvMapping {
  const delimiter = guessDelimiter(text);
  const first = sampleRecords(text, delimiter, 2);
  const hasHeader = first.length > 0 && !/\d/.test(first[0].join(''));
  const row = first[hasHeader ? 1 : 0] ?? [];
  const dateColumn = Math.max(
    row.findIndex((cell) => /^\s*\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}/.test(cell)),
    0,
  );
  const firstDate = row[dateColumn]?.trim() ?? '';
  return {
    dateColumn,
    labelColumn: 1,
    amountColumn: 2,
    delimiter,
    hasHeader,
    dateFormat: /^\d{4}-/.test(firstDate) ? 'YYYY-MM-DD' : 'DD/MM/YYYY',
    decimalMark: delimiter === ';' ? ',' : '.',
  };
}

const STORAGE_PREFIX = 'bagheera.csvMapping.';

function isColumn(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) < CSV_MAX_COLUMNS;
}

function isMapping(value: unknown): value is CsvMapping {
  const m = value as Partial<Record<keyof CsvMapping, unknown>> | null;
  return (
    typeof m === 'object' &&
    m !== null &&
    isColumn(m.dateColumn) &&
    isColumn(m.labelColumn) &&
    isColumn(m.amountColumn) &&
    (CSV_DELIMITERS as readonly unknown[]).includes(m.delimiter) &&
    typeof m.hasHeader === 'boolean' &&
    (CSV_DATE_FORMATS as readonly unknown[]).includes(m.dateFormat) &&
    (CSV_DECIMAL_MARKS as readonly unknown[]).includes(m.decimalMark)
  );
}

// The mapping last used to import a CSV file into this account on this
// browser; null when there is none, or it cannot be read.
export function storedMapping(accountId: string): CsvMapping | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_PREFIX + accountId) ?? 'null');
    return isMapping(value) ? value : null;
  } catch {
    // Blocked storage, or not JSON.
    return null;
  }
}

export function storeMapping(accountId: string, mapping: CsvMapping): void {
  try {
    localStorage.setItem(STORAGE_PREFIX + accountId, JSON.stringify(mapping));
  } catch {
    // Storage blocked — the mapping just won't be offered next time.
  }
}
