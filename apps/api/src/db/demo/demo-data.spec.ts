import { REPORT_BREAKDOWN_LIMIT, TRANSFER_PAYMENT_METHOD_IDS } from '@bagheera/reference-data';
import { categorySeeds, paymentMethodSeeds } from '../seed-data.js';
import {
  dayOfMonthBefore,
  daysBefore,
  demoPlan,
  HISTORY_MONTHS,
  type CategoryPath,
  type DemoScheduler,
} from './demo-data.js';

const TODAY = '2026-03-15';
const plan = demoPlan(TODAY);
const accounts = plan.banks.flatMap((b) => b.accounts);
const operations = accounts.flatMap((a) => a.operations);
const entries = accounts.flatMap((a) => [...a.operations, ...a.schedulers]);

function categoryType(path: CategoryPath) {
  const group = categorySeeds.find((seed) => seed.name === path[0]);
  return path.length === 1
    ? group?.type
    : group?.children?.find((child) => child.name === path[1])?.type;
}

// Occurrence dates up to `today`, as the app generates them (days ≤ 28: no month clamps them).
function occurrences(s: DemoScheduler, today: string): string[] {
  const step = s.frequencyUnit === 'year' ? 12 * s.frequencyValue : s.frequencyValue;
  const [year, month, day] = s.valueDate.split('-').map(Number);
  const end = s.limitDate !== null && s.limitDate < today ? s.limitDate : today;
  const dates: string[] = [];
  for (let n = 0; ; n++) {
    const date = new Date(Date.UTC(year, month - 1 + n * step, day)).toISOString().slice(0, 10);
    if (date > end) return dates;
    dates.push(date);
  }
}

describe('daysBefore', () => {
  it('counts back across month and year ends', () => {
    expect(daysBefore('2026-03-01', 1)).toBe('2026-02-28');
    expect(daysBefore('2026-01-05', 10)).toBe('2025-12-26');
    expect(daysBefore('2026-03-15', 0)).toBe('2026-03-15');
  });
});

describe('dayOfMonthBefore', () => {
  it('picks a day of an earlier month, across a year end', () => {
    expect(dayOfMonthBefore('2026-03-31', 1, 28)).toBe('2026-02-28');
    expect(dayOfMonthBefore('2026-02-10', 4, 1)).toBe('2025-10-01');
  });
});

describe('demoPlan', () => {
  it('is the same plan for the same day', () => {
    expect(demoPlan(TODAY)).toEqual(plan);
  });

  it('spans more than the charts’ 24-month range', () => {
    const oldest = operations.map((op) => op.valueDate).sort()[0];
    expect(oldest < dayOfMonthBefore(TODAY, 24, 1)).toBe(true);
    expect(HISTORY_MONTHS).toBeGreaterThan(24);
    expect(operations.length).toBeGreaterThan(500);
  });

  it('only names seeded categories, of the entry’s type', () => {
    for (const entry of entries) {
      if (entry.category) {
        expect({ path: entry.category, type: categoryType(entry.category) }).toEqual({
          path: entry.category,
          type: entry.type,
        });
      }
    }
  });

  it('only uses payment methods of the entry’s type', () => {
    for (const entry of entries) {
      const method = paymentMethodSeeds.find((seed) => seed.id === entry.paymentMethodId);
      expect({ thirdParty: entry.thirdParty, type: method?.type }).toEqual({
        thirdParty: entry.thirdParty,
        type: entry.type,
      });
    }
  });

  it('has positive amounts and unique account keys', () => {
    expect(entries.every((entry) => entry.amount > 0)).toBe(true);
    expect(accounts.every((a) => a.openingBalance.amount > 0)).toBe(true);
    expect(new Set(accounts.map((a) => a.key)).size).toBe(accounts.length);
  });

  it('transfers by a transfer method to another open account in the same currency', () => {
    const transfers = accounts.flatMap((a) =>
      a.schedulers.filter((s) => s.transferAccount !== null).map((s) => ({ from: a, s })),
    );
    expect(transfers.length).toBeGreaterThan(0);
    for (const { from, s } of transfers) {
      const to = accounts.find((a) => a.key === s.transferAccount);
      expect(to?.currency).toBe(from.currency);
      expect(to?.key).not.toBe(from.key);
      expect(to?.closed).toBe(false);
      expect(TRANSFER_PAYMENT_METHOD_IDS).toContain(s.paymentMethodId);
    }
  });

  it('keeps schedulers off closed accounts, which a closed bank’s are', () => {
    for (const b of plan.banks) {
      for (const a of b.accounts) {
        if (b.closed) expect(a.closed).toBe(true);
        if (a.closed) expect(a.schedulers).toEqual([]);
      }
    }
    expect(accounts.some((a) => a.closed && a.operations.length > 0)).toBe(true);
  });

  it('dates everything after the opening balances and no later than today', () => {
    for (const a of accounts) {
      for (const entry of [...a.operations, ...a.schedulers]) {
        expect(entry.valueDate > a.openingBalance.valueDate).toBe(true);
        expect(entry.valueDate <= TODAY).toBe(true);
      }
    }
  });

  it('leaves only the last days unreconciled', () => {
    expect(operations.some((op) => !op.reconciled)).toBe(true);
    for (const op of operations) {
      expect(op.reconciled).toBe(op.valueDate < daysBefore(TODAY, 10));
    }
  });

  it('hands over from the old salary to the new one without a gap or an overlap', () => {
    const checking = accounts.find((a) => a.key === 'checking')!;
    const payroll = checking.schedulers
      .filter((s) => s.thirdParty === 'Acme Corp payroll')
      .flatMap((s) => occurrences(s, TODAY));
    const months = payroll.map((date) => date.slice(0, 7));
    expect(new Set(months).size).toBe(months.length);
    expect(months).toHaveLength(HISTORY_MONTHS - 1);
  });

  it.each(['2026-03-15', '2026-07-31', '2027-01-02'])(
    'leaves every account in credit once the schedulers ran, on %s',
    (today) => {
      const dayPlan = demoPlan(today).banks.flatMap((b) => b.accounts);
      const balances = new Map<string, number>(
        dayPlan.map((a) => [a.key, a.openingBalance.amount as number]),
      );
      const add = (key: string, amount: number) => balances.set(key, balances.get(key)! + amount);
      for (const a of dayPlan) {
        for (const op of a.operations) add(a.key, (op.type === 'credit' ? 1 : -1) * op.amount);
        for (const s of a.schedulers) {
          const total = occurrences(s, today).length * s.amount;
          add(a.key, s.type === 'credit' ? total : -total);
          if (s.transferAccount) add(s.transferAccount, s.type === 'credit' ? -total : total);
        }
      }
      for (const [key, balance] of balances) {
        expect({ key, inCredit: balance > 0 }).toEqual({ key, inCredit: true });
      }
    },
  );

  it('builds reports on accounts and categories of the plan', () => {
    expect(plan.reports.length).toBeGreaterThanOrEqual(5);
    expect(plan.reports.some((r) => r.homepage)).toBe(true);
    const keys = new Set(accounts.map((a) => a.key));
    const tags = new Set(operations.flatMap((op) => op.tags));
    for (const r of plan.reports) {
      expect(r.accounts.every((key) => keys.has(key))).toBe(true);
      expect(r.categories.every((path) => categoryType(path) !== undefined)).toBe(true);
      expect(r.tags.every((tag) => tags.has(tag))).toBe(true);
      // The report table's check constraints.
      expect(r.period !== null).toBe(r.display === 'periodic' || r.display === 'cumulative');
      if (r.display === 'breakdown') {
        expect(r.breakdownBy).not.toBeNull();
        expect(r.breakdownLimit).toBeGreaterThanOrEqual(REPORT_BREAKDOWN_LIMIT.MIN);
        expect(r.breakdownLimit).toBeLessThanOrEqual(REPORT_BREAKDOWN_LIMIT.MAX);
        expect(r.measure).not.toBe('net');
      } else {
        expect([r.breakdownBy, r.breakdownLimit]).toEqual([null, null]);
      }
      expect(r.dateFrom !== null).toBe(r.range === 'custom');
    }
  });
});
