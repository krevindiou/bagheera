import { reportOperationConditions } from './report-filters.js';
import { report } from '../db/schema/index.js';

type ReportPick = Pick<
  typeof report.$inferSelect,
  'valueDateStart' | 'valueDateEnd' | 'thirdParties' | 'reconciledOnly' | 'tags'
>;

const TODAY = '2026-12-21';

const baseReport: ReportPick = {
  valueDateStart: null,
  valueDateEnd: null,
  thirdParties: null,
  reconciledOnly: false,
  tags: [],
};

describe('reportOperationConditions', () => {
  it('always scopes to the given account ids and drops transfers between them, opening balances and future operations, even with no other filters set', () => {
    const conditions = reportOperationConditions(baseReport, ['account-1', 'account-2'], TODAY);
    expect(conditions).toHaveLength(4);
  });

  it('adds a lower bound when valueDateStart is set', () => {
    const conditions = reportOperationConditions(
      { ...baseReport, valueDateStart: '2026-01-01' },
      ['account-1'],
      TODAY,
    );
    expect(conditions).toHaveLength(5);
  });

  it('adds an upper bound when valueDateEnd is set', () => {
    const conditions = reportOperationConditions(
      { ...baseReport, valueDateEnd: '2026-12-31' },
      ['account-1'],
      TODAY,
    );
    expect(conditions).toHaveLength(5);
  });

  it('adds a tag filter when tags are set', () => {
    const conditions = reportOperationConditions(
      { ...baseReport, tags: ['Kitchen'] },
      ['account-1'],
      TODAY,
    );
    expect(conditions).toHaveLength(5);
  });

  it('adds a third-party text search when thirdParties is set', () => {
    const conditions = reportOperationConditions(
      { ...baseReport, thirdParties: 'landlord' },
      ['account-1'],
      TODAY,
    );
    expect(conditions).toHaveLength(5);
  });

  it('adds a reconciled-only condition when reconciledOnly is true', () => {
    const conditions = reportOperationConditions(
      { ...baseReport, reconciledOnly: true },
      ['account-1'],
      TODAY,
    );
    expect(conditions).toHaveLength(5);
  });

  it('omits the category condition when categoryIds is left at its default (empty)', () => {
    const conditions = reportOperationConditions(baseReport, ['account-1'], TODAY);
    expect(conditions).toHaveLength(4);
  });

  it('adds a category condition when categoryIds is non-empty', () => {
    const conditions = reportOperationConditions(baseReport, ['account-1'], TODAY, [
      'cat-1',
      'cat-2',
    ]);
    expect(conditions).toHaveLength(5);
  });

  it('combines every filter when all are set', () => {
    const conditions = reportOperationConditions(
      {
        valueDateStart: '2026-01-01',
        valueDateEnd: '2026-12-31',
        thirdParties: 'landlord',
        reconciledOnly: true,
        tags: ['Kitchen'],
      },
      ['account-1'],
      TODAY,
      ['cat-1'],
    );
    // accountIds + internal transfers + opening balance + future + start + end + thirdParties + reconciledOnly + categoryIds + tags
    expect(conditions).toHaveLength(10);
  });
});
