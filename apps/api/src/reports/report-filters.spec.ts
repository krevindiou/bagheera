import { reportOperationConditions } from './report-filters.js';
import type { ReportScope } from './report-scope.js';

const base: ReportScope = {
  accountIds: ['account-1', 'account-2'],
  categoryIds: [],
  tags: [],
  thirdParty: null,
  from: null,
  to: '2026-12-21',
  today: '2026-12-21',
  measure: 'net',
};

describe('reportOperationConditions', () => {
  it('always scopes to the accounts and drops transfers between them, opening balances and operations after the range, even with no other filters set', () => {
    expect(reportOperationConditions(base)).toHaveLength(4);
  });

  it('adds a lower bound when the range has a start', () => {
    expect(reportOperationConditions({ ...base, from: '2026-01-01' })).toHaveLength(5);
  });

  it('keeps only debits for the expense measure', () => {
    expect(reportOperationConditions({ ...base, measure: 'expense' })).toHaveLength(5);
  });

  it('keeps only credits for the income measure', () => {
    expect(reportOperationConditions({ ...base, measure: 'income' })).toHaveLength(5);
  });

  it('adds a category condition when categories are set', () => {
    expect(reportOperationConditions({ ...base, categoryIds: ['cat-1'] })).toHaveLength(5);
  });

  it('adds a tag filter when tags are set', () => {
    expect(reportOperationConditions({ ...base, tags: ['Kitchen'] })).toHaveLength(5);
  });

  it('adds a third-party text search when a third party is set', () => {
    expect(reportOperationConditions({ ...base, thirdParty: 'landlord' })).toHaveLength(5);
  });

  it('combines every filter when all are set', () => {
    const conditions = reportOperationConditions({
      ...base,
      from: '2026-01-01',
      measure: 'expense',
      categoryIds: ['cat-1'],
      tags: ['Kitchen'],
      thirdParty: 'landlord',
    });
    expect(conditions).toHaveLength(9);
  });
});
