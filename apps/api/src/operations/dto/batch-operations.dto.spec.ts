import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { BatchReconcileDto, BatchUpdateOperationsDto } from './batch-operations.dto.js';

const UUID_V7 = '00000000-0000-7000-8000-000000000001';

describe('BatchReconcileDto', () => {
  it('accepts reconciled omitted, true or false', async () => {
    for (const extra of [{}, { reconciled: true }, { reconciled: false }]) {
      const dto = plainToInstance(BatchReconcileDto, { ids: [UUID_V7], ...extra });
      expect(await validate(dto)).toEqual([]);
    }
  });

  it('rejects a non-boolean reconciled', async () => {
    const dto = plainToInstance(BatchReconcileDto, { ids: [UUID_V7], reconciled: 'no' });
    expect((await validate(dto))[0]?.constraints).toHaveProperty('isBoolean');
  });
});

describe('BatchUpdateOperationsDto', () => {
  it('accepts a category id, or null to clear it', async () => {
    for (const categoryId of [UUID_V7, null]) {
      const dto = plainToInstance(BatchUpdateOperationsDto, { ids: [UUID_V7], categoryId });
      expect(await validate(dto)).toEqual([]);
    }
  });

  it('rejects a category id that is not a uuid', async () => {
    const dto = plainToInstance(BatchUpdateOperationsDto, { ids: [UUID_V7], categoryId: 'x' });
    expect((await validate(dto))[0]?.constraints).toHaveProperty('isUuid');
  });

  it('normalizes the tags to add and remove', async () => {
    const dto = plainToInstance(BatchUpdateOperationsDto, {
      ids: [UUID_V7],
      addTags: [' Works ', 'works', ''],
      removeTags: ['Old ', 'OLD'],
    });
    expect(await validate(dto)).toEqual([]);
    expect(dto.addTags).toEqual(['Works']);
    expect(dto.removeTags).toEqual(['Old']);
  });

  it('rejects more than 10 tags to add', async () => {
    const dto = plainToInstance(BatchUpdateOperationsDto, {
      ids: [UUID_V7],
      addTags: Array.from({ length: 11 }, (_, i) => `t${i}`),
    });
    expect((await validate(dto))[0]?.constraints).toHaveProperty('arrayMaxSize');
  });
});
