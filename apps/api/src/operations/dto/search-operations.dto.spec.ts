// @Type() needs Reflect.getMetadata, which Nest loads at runtime but an
// isolated unit test doesn't.
import 'reflect-metadata';
import { AMOUNT_CEILING } from '@bagheera/money';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SearchOperationsDto } from './search-operations.dto.js';

const UUID_V7 = '00000000-0000-7000-8000-000000000001';

describe('SearchOperationsDto', () => {
  it('accepts just the required accountId — every other field is optional', async () => {
    const dto = plainToInstance(SearchOperationsDto, { accountId: UUID_V7 });
    expect(await validate(dto)).toEqual([]);
  });

  it('rejects a missing accountId', async () => {
    const dto = plainToInstance(SearchOperationsDto, {});
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'accountId')).toBe(true);
  });

  it('rejects a type outside debit/credit', async () => {
    const dto = plainToInstance(SearchOperationsDto, {
      accountId: UUID_V7,
      type: 'transfer',
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'type')).toBe(true);
  });

  it('accepts up to 150 categoryIds and rejects more', async () => {
    const withCategories = (count: number) =>
      plainToInstance(SearchOperationsDto, {
        accountId: UUID_V7,
        categoryIds: Array.from({ length: count }, () => UUID_V7),
      });
    expect(await validate(withCategories(150))).toEqual([]);
    const errors = await validate(withCategories(151));
    expect(errors.some((e) => e.property === 'categoryIds')).toBe(true);
  });

  it('normalizes tags and rejects an empty tag list', async () => {
    const dto = plainToInstance(SearchOperationsDto, {
      accountId: UUID_V7,
      tags: [' Kitchen ', 'kitchen'],
    });
    expect(dto.tags).toEqual(['Kitchen']);
    expect(await validate(dto)).toEqual([]);

    const empty = plainToInstance(SearchOperationsDto, { accountId: UUID_V7, tags: [] });
    const errors = await validate(empty);
    expect(errors.some((e) => e.property === 'tags')).toBe(true);
  });

  it('rejects an invalid dateFrom', async () => {
    const dto = plainToInstance(SearchOperationsDto, {
      accountId: UUID_V7,
      dateFrom: 'not-a-date',
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'dateFrom')).toBe(true);
  });

  it('rejects a dateTo before dateFrom', async () => {
    const dto = plainToInstance(SearchOperationsDto, {
      accountId: UUID_V7,
      dateFrom: '2026-12-01',
      dateTo: '2026-01-01',
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'dateTo')).toBe(true);
  });

  it('accepts a dateTo equal to dateFrom', async () => {
    const dto = plainToInstance(SearchOperationsDto, {
      accountId: UUID_V7,
      dateFrom: '2026-01-01',
      dateTo: '2026-01-01',
    });
    expect(await validate(dto)).toEqual([]);
  });

  it('rejects a non-boolean reconciled', async () => {
    const dto = plainToInstance(SearchOperationsDto, {
      accountId: UUID_V7,
      reconciled: 'yes',
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'reconciled')).toBe(true);
  });

  it('validates nested amountComparators via @ValidateNested/@Type, rejecting a bad operator', async () => {
    const dto = plainToInstance(SearchOperationsDto, {
      accountId: UUID_V7,
      amountComparators: [{ operator: 'between', value: 10 }],
    });
    const errors = await validate(dto);
    const nested = errors.find((e) => e.property === 'amountComparators');
    // Array-index wrapper, then the nested DTO's field errors.
    expect(nested?.children?.[0]?.children?.[0]?.constraints).toHaveProperty('isIn');
  });

  it('validates nested amountComparators, rejecting a value above AMOUNT_CEILING', async () => {
    const dto = plainToInstance(SearchOperationsDto, {
      accountId: UUID_V7,
      amountComparators: [{ operator: 'gte', value: AMOUNT_CEILING + 1 }],
    });
    const errors = await validate(dto);
    const nested = errors.find((e) => e.property === 'amountComparators');
    expect(nested?.children?.[0]?.children?.[0]?.constraints).toHaveProperty('max');
  });

  it('accepts a fully populated, valid search', async () => {
    const dto = plainToInstance(SearchOperationsDto, {
      accountId: UUID_V7,
      type: 'debit',
      thirdParty: 'Landlord',
      categoryIds: [UUID_V7],
      paymentMethodIds: [UUID_V7],
      amountComparators: [
        { operator: 'gte', value: 10 },
        { operator: 'lte', value: 500 },
      ],
      dateFrom: '2026-01-01',
      dateTo: '2026-12-31',
      notes: 'rent',
      reconciled: true,
    });
    expect(await validate(dto)).toEqual([]);
  });
});
