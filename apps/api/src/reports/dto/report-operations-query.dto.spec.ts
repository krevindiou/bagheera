// @Type() needs Reflect.getMetadata, which Nest loads at runtime but an
// isolated unit test doesn't.
import 'reflect-metadata';
import { FIELD_LIMITS } from '@bagheera/reference-data';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ReportOperationsQueryDto } from './report-operations-query.dto.js';

async function invalid(query: object): Promise<string[]> {
  const errors = await validate(plainToInstance(ReportOperationsQueryDto, query));
  return errors.map((error) => error.property);
}

describe('ReportOperationsQueryDto', () => {
  it('accepts no filter, or a currency, a bucket and its kind', async () => {
    expect(await invalid({})).toEqual([]);
    expect(await invalid({ currency: 'EUR', bucket: '', kind: 'item' })).toEqual([]);
  });

  it('refuses an unknown currency or kind and an overlong bucket', async () => {
    expect(await invalid({ currency: 'XXX' })).toEqual(['currency']);
    expect(await invalid({ bucket: 'rest', kind: 'other' })).toEqual(['kind']);
    expect(await invalid({ bucket: 'x'.repeat(FIELD_LIMITS.THIRD_PARTY + 1) })).toEqual(['bucket']);
  });
});
