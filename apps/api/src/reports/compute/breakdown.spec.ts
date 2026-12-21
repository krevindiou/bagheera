import { sql } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { vi } from 'vitest';
import { fakeSelect } from '../../test-support/fake-select.js';
import type { ReportScope } from '../report-scope.js';
import { breakdownKey, computeBreakdown, topBreakdownKeys } from './breakdown.js';

const scope: ReportScope = {
  accountIds: ['account-1'],
  categoryIds: [],
  tags: [],
  thirdParty: null,
  from: null,
  to: '2026-12-21',
  today: '2026-12-21',
  measure: 'income',
};

type Row = {
  currency: string;
  key: string;
  label: string | null;
  kind: string;
  value: string;
  rank: number;
};

function dbWith(rows: Row[]) {
  const grouped = fakeSelect([], '');
  grouped.getSQL = vi.fn().mockReturnValue(sql`select 1`);
  return {
    select: vi.fn().mockReturnValue(grouped),
    execute: vi.fn().mockResolvedValue({ rows }),
  } as unknown as NodePgDatabase;
}

const row = (kind: string, key: string, value: number, rank: number, currency = 'EUR'): Row => ({
  currency,
  key,
  label: kind === 'item' ? key.toUpperCase() : null,
  kind,
  value: String(value),
  rank,
});

describe('computeBreakdown', () => {
  it('orders the ranked items, then the uncategorized, then the rest, per currency', async () => {
    const result = await computeBreakdown(
      dbWith([
        row('rest', 'rest', 5, 3),
        row('uncategorized', 'uncategorized', 7, 1),
        row('item', 'b', 20, 2),
        row('item', 'a', 30, 1),
        row('item', 'c', 4, 1, 'USD'),
      ]),
      scope,
      'category',
      2,
    );

    const a = { key: 'a', label: 'A', kind: 'item', value: 30 };
    expect(result).toEqual([
      {
        currency: 'EUR',
        figures: { total: 62, biggest: a },
        items: [
          a,
          { key: 'b', label: 'B', kind: 'item', value: 20 },
          { key: 'uncategorized', label: null, kind: 'uncategorized', value: 7 },
          { key: 'rest', label: null, kind: 'rest', value: 5 },
        ],
      },
      {
        currency: 'USD',
        figures: { total: 4, biggest: { key: 'c', label: 'C', kind: 'item', value: 4 } },
        items: [{ key: 'c', label: 'C', kind: 'item', value: 4 }],
      },
    ]);
  });

  it('drops an empty rest or uncategorized line, never an item, and names no biggest without items', async () => {
    const [net, uncategorized] = await computeBreakdown(
      dbWith([
        row('item', 'a', 0, 1),
        row('rest', 'rest', 0, 2),
        row('uncategorized', 'uncategorized', 3, 1, 'USD'),
      ]),
      scope,
      'third_party',
      1,
    );

    expect(net.items).toEqual([{ key: 'a', label: 'A', kind: 'item', value: 0 }]);
    expect(uncategorized.figures).toEqual({ total: 3, biggest: null });
  });
});

describe('breakdown keys', () => {
  it('builds the key of each breakdown and the query of the top keys', () => {
    for (const by of [
      'parent_category',
      'category',
      'third_party',
      'payment_method',
      'account',
    ] as const) {
      expect(breakdownKey(by)).toBeDefined();
    }
    expect(topBreakdownKeys(dbWith([]), scope, 'account', 8)).toBeDefined();
  });
});
