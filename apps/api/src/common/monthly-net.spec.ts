import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { MinorUnits } from './money.js';
import { monthlyNetByAccount, toSynthesisChartRow, usageByAccount } from './monthly-net.js';
import { vi } from 'vitest';

describe('monthlyNetByAccount', () => {
  it("doesn't query at all for no accounts", async () => {
    const select = vi.fn();
    const db = { select } as unknown as NodePgDatabase;
    await expect(monthlyNetByAccount(db, [])).resolves.toEqual([]);
    expect(select).not.toHaveBeenCalled();
  });

  // Postgres returns sum() over bigint as a numeric string.
  it("turns each row's summed net into a number", async () => {
    const groupBy = vi
      .fn()
      .mockResolvedValue([{ accountId: 'a1', month: '2025-01-01', net: '-200000', count: 3 }]);
    const db = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({ groupBy }),
        }),
      }),
    } as unknown as NodePgDatabase;

    await expect(monthlyNetByAccount(db, ['a1'])).resolves.toEqual([
      { accountId: 'a1', month: '2025-01-01', net: -200000, count: 3 },
    ]);
  });
});

describe('toSynthesisChartRow', () => {
  it('carries a positive or zero net as a credit', () => {
    expect(toSynthesisChartRow({ month: '2025-01-01', net: 500 as MinorUnits }, 'EUR')).toEqual({
      currency: 'EUR',
      credit: 500,
      debit: null,
      valueDate: '2025-01-01',
    });
    expect(toSynthesisChartRow({ month: '2025-01-01', net: 0 as MinorUnits }, 'EUR')).toEqual({
      currency: 'EUR',
      credit: 0,
      debit: null,
      valueDate: '2025-01-01',
    });
  });

  it('carries a negative net as a debit of its size', () => {
    expect(toSynthesisChartRow({ month: '2025-02-01', net: -300 as MinorUnits }, 'USD')).toEqual({
      currency: 'USD',
      credit: null,
      debit: 300,
      valueDate: '2025-02-01',
    });
  });
});

describe('usageByAccount', () => {
  const row = (accountId: string, month: string, count: number) => ({
    accountId,
    month,
    net: 0 as MinorUnits,
    count,
  });

  it('sums the last 12 calendar months, this one included, and drops older ones', () => {
    const usage = usageByAccount(
      [
        row('a1', '2025-02-01', 100),
        row('a1', '2025-03-01', 2),
        row('a1', '2026-02-01', 3),
        row('a2', '2026-01-01', 1),
      ],
      '2026-02-14',
    );
    expect(usage.get('a1')).toBe(5);
    expect(usage.get('a2')).toBe(1);
    expect(usage.has('a3')).toBe(false);
  });
});
