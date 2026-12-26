import { IMPORT_LIMITS } from '@bagheera/reference-data';
import { parseCsv, type CsvMapping } from './csv.js';
import { OfxFormatError, OfxLimitError } from './ofx.js';
import { readRows } from './rows/read-rows.js';

const MAPPING: CsvMapping = {
  dateColumn: 0,
  labelColumn: 1,
  amountColumn: 2,
  delimiter: ';',
  hasHeader: true,
  dateFormat: 'DD/MM/YYYY',
  decimalMark: ',',
};

const read = (text: string | Buffer, mapping: Partial<CsvMapping> = {}, maxRows = 100) =>
  parseCsv(
    typeof text === 'string' ? Buffer.from(text) : text,
    { ...MAPPING, ...mapping },
    {
      maxRows,
      currency: 'EUR',
    },
  );

describe('parseCsv', () => {
  it('reads each row as an OFX row would be, in the given currency', () => {
    expect(read('Date;Label;Amount\n05/03/2026;Bakery;-12,50\n')).toEqual({
      kind: 'bank',
      currency: 'EUR',
      rows: [
        {
          date: '20260305',
          amount: '-12.50',
          type: null,
          name: 'Bakery',
          memo: '',
          reference: null,
        },
      ],
      closing: null,
      accountRef: null,
    });
  });

  it('takes the columns the mapping names, whatever their order', () => {
    const { rows } = read('x,1234.5,Coffee shop,2026-03-07 10:42:00\n', {
      dateColumn: 3,
      labelColumn: 2,
      amountColumn: 1,
      delimiter: ',',
      hasHeader: false,
      dateFormat: 'YYYY-MM-DD',
      decimalMark: '.',
    });
    expect(rows).toEqual([expect.objectContaining({ date: '20260307', amount: '1234.5' })]);
    expect(rows[0].name).toBe('Coffee shop');
  });

  it('reads a tab-separated file', () => {
    const { rows } = read('05/03/2026\tBakery\t-1\n', { delimiter: '\t', hasHeader: false });
    expect(rows[0]).toMatchObject({ date: '20260305', name: 'Bakery', amount: '-1' });
  });

  it.each([
    ['DD/MM/YYYY', '5/3/2026', '20260305'],
    ['DD/MM/YYYY', '05.03.2026', '20260305'],
    ['MM/DD/YYYY', '03/05/2026', '20260305'],
    ['YYYY-MM-DD', '2026-03-05T10:00:00Z', '20260305'],
  ] as const)('reads a %s date written %s', (dateFormat, cell, date) => {
    expect(read(`h;h;h\n${cell};x;1\n`, { dateFormat }).rows[0].date).toBe(date);
  });

  it.each([
    [',', '-1 234,56', '-1234.56'],
    [',', '1.234.567,8', '1234567.8'],
    [',', '+12', '+12'],
    ['.', '-1,234.56', '-1234.56'],
    ['.', "1'234.50", '1234.50'],
    ['.', ' - 3.00 ', '-3.00'],
  ] as const)('reads an amount with a %s decimal mark written %s', (decimalMark, cell, amount) => {
    const delimiter = decimalMark === ',' ? ';' : '\t';
    const text =
      ['d', 'l', 'a'].join(delimiter) + `\n${['05/03/2026', 'x', cell].join(delimiter)}\n`;
    expect(read(text, { decimalMark, delimiter }).rows[0].amount).toBe(amount);
  });

  it('passes a cell it cannot read on as written, for the row to be refused', () => {
    const { rows } = read('h;h;h\nyesterday;Bakery;twelve\n05/03/2026;Coffee;\n');
    expect(rows.map(({ date, amount }) => ({ date, amount }))).toEqual([
      { date: 'yesterday', amount: 'twelve' },
      { date: '20260305', amount: null },
    ]);
    expect(readRows(rows).map((row) => row.status === 'invalid' && row.reason)).toEqual([
      'date_invalid',
      'cell_missing',
    ]);
  });

  it('never reads a day and a month in the order the mapping does not give', () => {
    const [row] = readRows(read('h;h;h\n31/12/2026;x;1\n', { dateFormat: 'MM/DD/YYYY' }).rows);
    expect(row).toMatchObject({ status: 'invalid', reason: 'date_invalid' });
  });

  it('reads a row short of the mapped cells as missing them', () => {
    const [row] = readRows(read('h;h;h\n05/03/2026\n').rows);
    expect(row).toMatchObject({ status: 'invalid', reason: 'cell_missing' });
  });

  it('reads quoted cells holding the delimiter, quotes and line breaks', () => {
    const { rows } = read('h;h;h\r\n05/03/2026;"Shop; ""The"" best\r\nin town";"-1,00"\r\n');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: 'Shop; "The" best in town', amount: '-1.00' });
  });

  it('skips blank lines and takes a last line without a line break', () => {
    expect(read('\nh;h;h\n\n05/03/2026;a;1\n ; ; \n06/03/2026;b;2').rows).toHaveLength(2);
  });

  it('reads the first row as a row when there is no header', () => {
    expect(read('05/03/2026;a;1\n', { hasHeader: false }).rows).toHaveLength(1);
  });

  it('reads UTF-8 with or without its BOM, and Windows-1252 otherwise', () => {
    const text = 'h;h;h\n05/03/2026;Café;1\n';
    const bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text)]);
    expect(read(bom).rows[0].name).toBe('Café');
    expect(read(Buffer.from(text, 'latin1')).rows[0].name).toBe('Café');
    // The BOM is not read into the header's first cell.
    expect(read(bom, { hasHeader: false }).rows[0].date).toBe('h');
  });

  it('accepts exactly the row limit and refuses one more', () => {
    const rows = (count: number) =>
      ['h;h;h', ...Array.from({ length: count }, () => '05/03/2026;a;1')].join('\n');
    expect(read(rows(3), {}, 3).rows).toHaveLength(3);
    expect(() => read(rows(4), {}, 3)).toThrow(OfxLimitError);
  });

  it('refuses text longer than a file may be', () => {
    expect(() => read('a'.repeat(IMPORT_LIMITS.MAX_FILE_BYTES + 1))).toThrow(OfxFormatError);
    const header = 'h;h;h\n';
    expect(() =>
      read(header + 'a'.repeat(IMPORT_LIMITS.MAX_FILE_BYTES - header.length)),
    ).not.toThrow();
  });

  it.each([
    ['a NUL character', 'h;h;h\n05/03/2026;a\u0000b;1\n'],
    ['a quoted cell never closed', 'h;h;h\n05/03/2026;"a;1\n'],
    ['a header without the mapped columns', 'Date,Label,Amount\n05/03/2026,a,1\n'],
  ])('refuses %s', (_, text) => {
    expect(() => read(text)).toThrow(OfxFormatError);
  });
});
