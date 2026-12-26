import { IMPORT_LIMITS } from '@bagheera/reference-data';
import { BusinessError } from '../../common/filters/business-error.js';
import { OfxFormatError, OfxLimitError, OfxStatementError, parseOfx } from './ofx.js';
import { invalidFile, readStatement } from './import.file.js';

vi.mock('./ofx.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./ofx.js')>()),
  parseOfx: vi.fn(),
}));

describe('readStatement', () => {
  const file = Buffer.from('ofx');

  const businessErrorOf = (fn: () => unknown) => {
    try {
      fn();
    } catch (err) {
      if (err instanceof BusinessError) return err.getResponse();
      throw err;
    }
    throw new Error('did not throw');
  };

  it('returns the statement it read', () => {
    const statement = { kind: 'bank', currency: 'EUR', rows: [] };
    vi.mocked(parseOfx).mockReturnValueOnce(statement as never);

    expect(readStatement(file)).toBe(statement);
  });

  it.each([
    ['a file with too many rows', new OfxLimitError(), 'import_too_many_rows'],
    [
      'a file with several statements',
      new OfxStatementError('several'),
      'import_statement_several',
    ],
    [
      'a statement of another kind',
      new OfxStatementError('unsupported'),
      'import_statement_unsupported',
    ],
    ['a file that is no OFX', new OfxFormatError(), 'import_file_invalid'],
  ])('answers %s with its business error', (_, failure, code) => {
    vi.mocked(parseOfx).mockImplementationOnce(() => {
      throw failure;
    });

    expect(businessErrorOf(() => readStatement(file))).toMatchObject({ code });
  });

  it('gives the number of rows allowed when there are too many', () => {
    vi.mocked(parseOfx).mockImplementationOnce(() => {
      throw new OfxLimitError();
    });

    expect(businessErrorOf(() => readStatement(file))).toMatchObject({
      params: { limit: expect.any(Number) as number },
    });
  });

  describe('a CSV file', () => {
    const csv = {
      mapping: {
        dateColumn: 0,
        labelColumn: 1,
        amountColumn: 2,
        delimiter: ',' as const,
        hasHeader: false,
        dateFormat: 'YYYY-MM-DD' as const,
        decimalMark: '.' as const,
      },
      currency: 'USD',
    };

    it('is read with its mapping, in the currency given, never as OFX', () => {
      vi.mocked(parseOfx).mockClear();
      const statement = readStatement(Buffer.from('2026-03-05,Bakery,-1\n'), csv);

      expect(statement).toMatchObject({
        kind: 'bank',
        currency: 'USD',
        rows: [{ name: 'Bakery' }],
      });
      expect(parseOfx).not.toHaveBeenCalled();
    });

    it.each([
      ['unreadable', Buffer.from('"never closed'), 'import_file_invalid'],
      [
        'too long',
        Buffer.from('2026-03-05,a,1\n'.repeat(IMPORT_LIMITS.MAX_ROWS + 1)),
        'import_too_many_rows',
      ],
    ])('answers a file %s with its business error', (_, content, code) => {
      expect(businessErrorOf(() => readStatement(content, csv))).toMatchObject({ code });
    });
  });

  it('lets an unexpected failure through', () => {
    const failure = new Error('boom');
    vi.mocked(parseOfx).mockImplementationOnce(() => {
      throw failure;
    });

    expect(() => readStatement(file)).toThrow(failure);
  });
});

describe('invalidFile', () => {
  it('is a 400 import_file_invalid carrying the message', () => {
    const error = invalidFile('nope');

    expect(error.getStatus()).toBe(400);
    expect(error.getResponse()).toMatchObject({ code: 'import_file_invalid', message: 'nope' });
  });
});
