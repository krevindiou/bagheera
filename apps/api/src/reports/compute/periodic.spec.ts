import type { ReportPeriod } from '@bagheera/reference-data';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { vi } from 'vitest';
import { fakeSelect } from '../../test-support/fake-select.js';
import type { ReportScope } from '../report-scope.js';
import { computeCumulative, computePeriodic } from './periodic.js';

const scope: ReportScope = {
  accountIds: ['account-1'],
  categoryIds: [],
  tags: [],
  thirdParty: null,
  from: '2026-10-01',
  to: '2026-12-21',
  today: '2026-12-21',
  measure: 'expense',
};

type Row = { currency: string; period: string; value: number };

function dbWith(rows: Row[]) {
  return {
    select: vi.fn().mockReturnValue(fakeSelect(rows, 'orderBy')),
  } as unknown as NodePgDatabase;
}

const periodic = (rows: Row[], over: Partial<ReportScope> = {}, period: ReportPeriod = 'month') =>
  computePeriodic(dbWith(rows), { ...scope, ...over }, period);

describe('computePeriodic', () => {
  it('zero-fills each currency from the range start and marks the current period partial', async () => {
    const result = await periodic([
      { currency: 'EUR', period: '2026-10-01', value: 100 },
      { currency: 'EUR', period: '2026-12-01', value: 30 },
      { currency: 'USD', period: '2026-12-01', value: 5 },
    ]);

    expect(result).toEqual([
      {
        currency: 'EUR',
        figures: {
          total: 130,
          averagePerPeriod: 50,
          lastCompletePeriod: { period: '2026-11-01', value: 0, partial: false },
        },
        points: [
          { period: '2026-10-01', value: 100, partial: false },
          { period: '2026-11-01', value: 0, partial: false },
          { period: '2026-12-01', value: 30, partial: true },
        ],
      },
      expect.objectContaining({
        currency: 'USD',
        points: [
          { period: '2026-10-01', value: 0, partial: false },
          { period: '2026-11-01', value: 0, partial: false },
          { period: '2026-12-01', value: 5, partial: true },
        ],
      }),
    ]);
  });

  it("starts at the currency's first period when the range has no start", async () => {
    const [eur] = await periodic([{ currency: 'EUR', period: '2026-11-01', value: 7 }], {
      from: null,
    });

    expect(eur.points!.map((point) => point.period)).toEqual(['2026-11-01', '2026-12-01']);
  });

  it('counts neither a period started before the range nor one cut by its end', async () => {
    const [eur] = await periodic(
      [
        { currency: 'EUR', period: '2026-01-01', value: 10 },
        { currency: 'EUR', period: '2026-04-01', value: 20 },
        { currency: 'EUR', period: '2026-07-01', value: 30 },
      ],
      { from: '2026-02-15', to: '2026-08-10' },
      'quarter',
    );

    // A range ending before today has no period in progress.
    expect(eur.points!.every((point) => !point.partial)).toBe(true);
    expect(eur.figures).toEqual({
      total: 60,
      averagePerPeriod: 20,
      lastCompletePeriod: { period: '2026-04-01', value: 20, partial: false },
    });
  });

  it('counts a period the range ends on its last day', async () => {
    const [eur] = await periodic(
      [{ currency: 'EUR', period: '2026-01-01', value: 10 }],
      { from: '2026-01-01', to: '2026-03-31' },
      'quarter',
    );

    expect(eur.figures.lastCompletePeriod).toEqual({
      period: '2026-01-01',
      value: 10,
      partial: false,
    });
  });

  it('averages the only period even when it is in progress', async () => {
    const [eur] = await periodic([{ currency: 'EUR', period: '2026-12-01', value: 9 }], {
      from: '2026-12-01',
    });

    expect(eur.figures).toEqual({ total: 9, averagePerPeriod: 9, lastCompletePeriod: null });
  });

  it('has no average when no period of several is complete', async () => {
    const [eur] = await periodic([{ currency: 'EUR', period: '2026-11-01', value: 4 }], {
      from: '2026-11-15',
    });

    expect(eur.points).toHaveLength(2);
    expect(eur.figures).toEqual({ total: 4, averagePerPeriod: null, lastCompletePeriod: null });
  });

  it('returns no currency when nothing matches', async () => {
    expect(await periodic([])).toEqual([]);
  });
});

describe('computeCumulative', () => {
  it('runs a total over the periods and counts them', async () => {
    const result = await computeCumulative(
      dbWith([
        { currency: 'EUR', period: '2026-10-01', value: 100 },
        { currency: 'EUR', period: '2026-12-01', value: -30 },
      ]),
      { ...scope, measure: 'net' },
      'month',
    );

    expect(result).toEqual([
      {
        currency: 'EUR',
        figures: { total: 70, periodCount: 3 },
        points: [
          { period: '2026-10-01', value: 100, partial: false },
          { period: '2026-11-01', value: 100, partial: false },
          { period: '2026-12-01', value: 70, partial: true },
        ],
      },
    ]);
  });
});
