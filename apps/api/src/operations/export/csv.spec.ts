import type { MinorUnits } from '../../common/money.js';
import { csvRow, formatAmount, rawCell, textCell } from './csv.js';

const minor = (value: number) => value as MinorUnits;

describe('formatAmount', () => {
  it("writes at least the currency's decimals", () => {
    expect(formatAmount(minor(125000), 'EUR')).toBe('12.50');
    expect(formatAmount(minor(120000), 'EUR')).toBe('12.00');
    expect(formatAmount(minor(12500000), 'JPY')).toBe('1250');
    expect(formatAmount(minor(12345000), 'KWD')).toBe('1234.500');
  });

  it('keeps every stored decimal beyond them', () => {
    expect(formatAmount(minor(123456), 'EUR')).toBe('12.3456');
    expect(formatAmount(minor(123450), 'EUR')).toBe('12.345');
    expect(formatAmount(minor(12500001), 'JPY')).toBe('1250.0001');
  });

  it('signs debits and handles amounts under one unit', () => {
    expect(formatAmount(minor(-125000), 'EUR')).toBe('-12.50');
    expect(formatAmount(minor(-50), 'EUR')).toBe('-0.005');
    expect(formatAmount(minor(0), 'EUR')).toBe('0.00');
  });

  it('stays exact at the amount ceiling, where a float would round', () => {
    expect(formatAmount(minor(9_999_999_999_999), 'EUR')).toBe('999999999.9999');
  });
});

describe('textCell', () => {
  it.each(['=SUM(A1)', '+33 6', '-2', '@cmd', '\tx', '\rx'])('defuses %j as a formula', (value) => {
    expect(textCell(value).replace(/^"/, '')).toMatch(/^'/);
  });

  it('leaves ordinary text alone', () => {
    expect(textCell('Café 2=3')).toBe('Café 2=3');
    expect(textCell('')).toBe('');
  });

  it('quotes separators, quotes and line breaks', () => {
    expect(textCell('a,b')).toBe('"a,b"');
    expect(textCell('say "hi"')).toBe('"say ""hi"""');
    expect(textCell('two\nlines')).toBe('"two\nlines"');
  });
});

describe('rawCell and csvRow', () => {
  it('never prefixes a negative amount', () => {
    expect(rawCell('-12.50')).toBe('-12.50');
  });

  it('ends a row with CRLF', () => {
    expect(csvRow(['a', '"b,c"'])).toBe('a,"b,c"\r\n');
  });
});
