import { HttpStatus } from '@nestjs/common';
import { IMPORT_LIMITS } from '@bagheera/reference-data';
import { BusinessError } from '../../common/filters/business-error.js';
import { parseCsv, type CsvMapping } from './csv.js';
import {
  OfxFormatError,
  OfxLimitError,
  OfxStatementError,
  parseOfx,
  type OfxStatement,
} from './ofx.js';

export function invalidFile(message: string): BusinessError {
  return new BusinessError(HttpStatus.BAD_REQUEST, 'import_file_invalid', message);
}

// Reads a bank file, answering what is wrong with it as a business error: an
// OFX file, or a CSV one when its mapping and the account's currency are given.
export function readStatement(
  buffer: Buffer,
  csv?: { mapping: CsvMapping; currency: string },
): OfxStatement {
  try {
    return csv
      ? parseCsv(buffer, csv.mapping, { maxRows: IMPORT_LIMITS.MAX_ROWS, currency: csv.currency })
      : parseOfx(buffer, { maxRows: IMPORT_LIMITS.MAX_ROWS });
  } catch (err) {
    if (err instanceof OfxLimitError) {
      throw new BusinessError(
        HttpStatus.BAD_REQUEST,
        'import_too_many_rows',
        'The file holds too many rows.',
        { limit: IMPORT_LIMITS.MAX_ROWS },
      );
    }
    if (err instanceof OfxStatementError) {
      throw err.reason === 'several'
        ? new BusinessError(
            HttpStatus.BAD_REQUEST,
            'import_statement_several',
            'The file holds more than one statement.',
          )
        : new BusinessError(
            HttpStatus.BAD_REQUEST,
            'import_statement_unsupported',
            'The statement is neither of a bank account nor of a credit card.',
          );
    }
    if (err instanceof OfxFormatError) {
      throw invalidFile(`The file is not a valid ${csv ? 'CSV' : 'OFX'} file.`);
    }
    throw err;
  }
}
