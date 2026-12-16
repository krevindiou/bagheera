import { TRANSFER_PAYMENT_METHOD_IDS } from '@bagheera/reference-data';
import { categorySeeds, paymentMethodSeeds } from '../seed-data.js';
import { dayOfMonthBefore, daysBefore, demoPlan, type CategoryPath } from './demo-data.js';

const TODAY = '2026-03-15';
const plan = demoPlan(TODAY);
const accounts = plan.flatMap((b) => b.accounts);
const entries = accounts.flatMap((a) => [...a.operations, ...a.schedulers]);

function categoryType(path: CategoryPath) {
  const group = categorySeeds.find((seed) => seed.name === path[0]);
  return path.length === 1
    ? group?.type
    : group?.children?.find((child) => child.name === path[1])?.type;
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

  it('transfers by a transfer method to another account in the same currency', () => {
    const transfers = accounts.flatMap((a) =>
      a.schedulers.filter((s) => s.transferAccount !== null).map((s) => ({ from: a, s })),
    );
    expect(transfers.length).toBeGreaterThan(0);
    for (const { from, s } of transfers) {
      const to = accounts.find((a) => a.key === s.transferAccount);
      expect(to?.currency).toBe(from.currency);
      expect(to?.key).not.toBe(from.key);
      expect(TRANSFER_PAYMENT_METHOD_IDS).toContain(s.paymentMethodId);
    }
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
    const operations = accounts.flatMap((a) => a.operations);
    expect(operations.some((op) => !op.reconciled)).toBe(true);
    for (const op of operations) {
      expect(op.reconciled).toBe(op.valueDate < daysBefore(TODAY, 10));
    }
  });
});
