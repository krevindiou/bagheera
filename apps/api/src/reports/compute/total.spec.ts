import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { vi } from 'vitest';
import { fakeSelect } from '../../test-support/fake-select.js';
import type { ReportScope } from '../report-scope.js';
import { lastOperationDates } from './last-operation.js';
import { computeTotal } from './total.js';

const scope: ReportScope = {
  accountIds: ['account-1'],
  categoryIds: [],
  tags: [],
  thirdParty: null,
  from: null,
  to: '2026-12-21',
  today: '2026-12-21',
  measure: 'net',
};

const dbWith = (rows: unknown[], last: string) =>
  ({ select: vi.fn().mockReturnValue(fakeSelect(rows, last)) }) as unknown as NodePgDatabase;

describe('computeTotal', () => {
  it("gives each currency's sum, count and first and last dates", async () => {
    const total = { value: -40, count: 3, firstDate: '2026-01-02', lastDate: '2026-11-30' };
    expect(await computeTotal(dbWith([{ currency: 'EUR', ...total }], 'orderBy'), scope)).toEqual([
      { currency: 'EUR', figures: { total: -40 }, total },
    ]);
  });
});

describe('lastOperationDates', () => {
  it('maps each currency to its latest value date', async () => {
    const dates = await lastOperationDates(
      dbWith([{ currency: 'EUR', date: '2026-11-30' }], 'groupBy'),
      { ...scope, measure: 'expense' },
    );
    expect([...dates]).toEqual([['EUR', '2026-11-30']]);
  });
});
