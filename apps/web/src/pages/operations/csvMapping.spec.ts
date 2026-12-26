import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  defaultMapping,
  guessDelimiter,
  isCsvFile,
  sampleRecords,
  storedMapping,
  storeMapping,
  type CsvMapping,
} from './csvMapping';

const MAPPING: CsvMapping = {
  dateColumn: 3,
  labelColumn: 4,
  amountColumn: 5,
  delimiter: ',',
  hasHeader: true,
  dateFormat: 'YYYY-MM-DD',
  decimalMark: '.',
};

describe('isCsvFile', () => {
  it.each([
    [new File([''], 'bank.CSV'), true],
    [new File([''], 'export', { type: 'text/csv' }), true],
    [new File([''], 'bank.ofx'), false],
  ])('tells a CSV file (%o)', (file, csv) => {
    expect(isCsvFile(file)).toBe(csv);
  });
});

describe('sampleRecords', () => {
  it('reads quoted cells, skips blank lines and stops at the most asked', () => {
    const text = '﻿a;"b;""c""\r\nd"\r\n\r\n1;2\n3;4\n';
    expect(sampleRecords(text, ';', 2)).toEqual([
      ['a', 'b;"c"\r\nd'],
      ['1', '2'],
    ]);
    expect(sampleRecords(text, ';', 10)).toHaveLength(3);
  });

  it('takes a last line without a line break, and ends at a quote left open', () => {
    expect(sampleRecords('a,b\nc,d', ',', 5)).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(sampleRecords('a,b\n"c,d', ',', 5)).toEqual([['a', 'b']]);
  });
});

describe('guessDelimiter', () => {
  it.each([
    ['Date;Label;Amount\n', ';'],
    ['Type,Product,Started Date\n', ','],
    ['Date\tLabel\n', '\t'],
    ['Amount\n', ','],
  ])('reads %j as delimited by %j', (text, delimiter) => {
    expect(guessDelimiter(text)).toBe(delimiter);
  });
});

describe('defaultMapping', () => {
  it('guesses a header, an ISO date and a point in a comma file', () => {
    expect(defaultMapping('Date,Label,Amount\n2026-03-05,Bakery,-1.5\n')).toEqual({
      dateColumn: 0,
      labelColumn: 1,
      amountColumn: 2,
      delimiter: ',',
      hasHeader: true,
      dateFormat: 'YYYY-MM-DD',
      decimalMark: '.',
    });
  });

  it('takes the first cell that looks like a date as the date', () => {
    expect(defaultMapping('Type,Started Date\nCARD,2026-03-05 10:00:00\n')).toMatchObject({
      dateColumn: 1,
      dateFormat: 'YYYY-MM-DD',
    });
  });

  it('guesses no header, the day first and a comma in a semicolon file', () => {
    expect(defaultMapping('05/03/2026;Bakery;-1,5\n')).toMatchObject({
      delimiter: ';',
      hasHeader: false,
      dateFormat: 'DD/MM/YYYY',
      decimalMark: ',',
    });
  });
});

describe('the mapping remembered per account', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is stored for its account only', () => {
    storeMapping('a1', MAPPING);
    expect(storedMapping('a1')).toEqual(MAPPING);
    expect(storedMapping('a2')).toBeNull();
  });

  it.each([
    ['not JSON', '{'],
    ['another shape', JSON.stringify({ ...MAPPING, delimiter: '|' })],
    ['a column out of range', JSON.stringify({ ...MAPPING, dateColumn: 100 })],
    ['null', 'null'],
  ])('is ignored when it is %s', (_, stored) => {
    localStorage.setItem('bagheera.csvMapping.a1', stored);
    expect(storedMapping('a1')).toBeNull();
  });

  it('is never there, and never fails, when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect(() => storeMapping('a1', MAPPING)).not.toThrow();
    expect(storedMapping('a1')).toBeNull();
  });
});
