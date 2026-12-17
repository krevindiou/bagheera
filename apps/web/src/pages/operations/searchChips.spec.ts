import { describe, expect, it } from 'vitest';
import { PAYMENT_METHOD_ID } from '../../domain/referenceData';
import type { Category, PaymentMethod } from '../../domain/referenceData';
import { isEmptyCriteria, searchChips, withoutChip } from './searchChips';

const categories: Category[] = [
  { id: 'c1', parentId: null, type: 'debit', name: 'Food' },
  { id: 'c2', parentId: 'c1', type: 'debit', name: 'Groceries' },
  { id: 'c3', parentId: null, type: 'debit', name: 'Home' },
  { id: 'c4', parentId: null, type: 'debit', name: 'Car' },
];
const paymentMethods: PaymentMethod[] = [
  { id: PAYMENT_METHOD_ID.CHECK_DEBIT, name: 'Check', type: 'debit' },
];
const ctx = { categories, paymentMethods, today: '2026-03-31' };

describe('searchChips', () => {
  it('labels each active criterion, in the bar order', () => {
    const chips = searchChips(
      {
        thirdParty: 'rent',
        dateFrom: '2026-02-01',
        dateTo: '2026-02-28',
        type: 'debit',
        categoryIds: ['c2', 'c3', 'c4'],
        paymentMethodIds: [PAYMENT_METHOD_ID.CHECK_DEBIT],
        amountComparators: [
          { operator: 'gte', value: 10 },
          { operator: 'lt', value: 99.5 },
        ],
        notes: 'keys',
        reconciled: false,
        tags: ['home', 'q1'],
      },
      ctx,
    );
    expect(chips).toEqual([
      { key: 'thirdParty', label: '“rent”' },
      { key: 'period', label: 'Last month' },
      { key: 'type', label: 'Expense' },
      { key: 'categories', label: 'Food > Groceries, Home +1' },
      { key: 'paymentMethods', label: 'Check' },
      { key: 'amount', label: '≥ 10 and < 99.5' },
      { key: 'notes', label: 'Notes: keys' },
      { key: 'reconciled', label: 'Not reconciled' },
      { key: 'tags', label: '#home #q1' },
    ]);
  });

  it('labels a custom range by its dates, or one end alone', () => {
    expect(searchChips({ dateFrom: '2026-02-03', dateTo: '2026-02-10' }, ctx)).toEqual([
      { key: 'period', label: 'Feb 3, 2026 – Feb 10, 2026' },
    ]);
    expect(searchChips({ dateFrom: '2026-02-03' }, ctx)[0].label).toBe('From Feb 3, 2026');
    expect(searchChips({ dateTo: '2026-02-10' }, ctx)[0].label).toBe('Until Feb 10, 2026');
  });

  it('marks a category no longer known, and reads a single amount condition', () => {
    expect(
      searchChips(
        { categoryIds: ['gone'], amountComparators: [{ operator: 'eq', value: 12 }] },
        ctx,
      ),
    ).toEqual([
      { key: 'categories', label: '?' },
      { key: 'amount', label: '= 12' },
    ]);
  });

  it('ignores empty values the server may send back', () => {
    expect(searchChips({ thirdParty: '', categoryIds: [], tags: [] }, ctx)).toEqual([]);
    expect(isEmptyCriteria({ thirdParty: '', categoryIds: [] })).toBe(true);
    expect(isEmptyCriteria({ reconciled: false })).toBe(false);
  });
});

describe('withoutChip', () => {
  it('removes one criterion, both period dates together', () => {
    expect(
      withoutChip({ thirdParty: 'rent', dateFrom: '2026-02-01', dateTo: '2026-02-28' }, 'period'),
    ).toEqual({ thirdParty: 'rent' });
    expect(
      withoutChip({ amountComparators: [{ operator: 'eq', value: 1 }], notes: 'x' }, 'amount'),
    ).toEqual({ notes: 'x' });
    expect(withoutChip({ categoryIds: ['c1'], tags: ['a'] }, 'categories')).toEqual({
      tags: ['a'],
    });
  });
});
