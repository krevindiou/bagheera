import { describe, expect, it } from 'vitest';
import type { Operation } from '../../domain/referenceData';
import { groupByDay } from './groupByDay';

const op = (id: string, valueDate: string, debit: number | null, credit: number | null) =>
  ({ id, valueDate, debit, credit }) as Operation;

describe('groupByDay', () => {
  it('groups consecutive rows of one day, in the list order, with the day total', () => {
    const groups = groupByDay([
      op('1', '2026-03-02', 500, null),
      op('2', '2026-03-02', null, 2000),
      op('3', '2026-03-01', 300, null),
    ]);
    expect(groups.map((g) => [g.date, g.total, g.items.map((i) => i.id)])).toEqual([
      ['2026-03-02', 1500, ['1', '2']],
      ['2026-03-01', -300, ['3']],
    ]);
  });

  it('gives nothing for no rows', () => {
    expect(groupByDay([])).toEqual([]);
  });
});
