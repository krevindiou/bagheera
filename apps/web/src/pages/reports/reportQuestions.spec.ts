import { describe, expect, it } from 'vitest';
import { REPORT_QUESTIONS, formForQuestion, type ReportQuestionId } from './reportQuestions';
import { reportSchema, scopedReportSchema } from './reports.schemas';

const t = (key: string) => `t:${key}`;

const form = (id: ReportQuestionId) => formForQuestion(id, t);

describe('REPORT_QUESTIONS', () => {
  it('lists the six questions in order', () => {
    expect(REPORT_QUESTIONS.map((q) => q.id)).toEqual([
      'spending_on',
      'income',
      'savings',
      'where',
      'project',
      'free',
    ]);
  });

  it('asks for a scope only for spending_on and project', () => {
    expect(REPORT_QUESTIONS.filter((q) => q.needsScope).map((q) => q.id)).toEqual([
      'spending_on',
      'project',
    ]);
  });
});

describe('formForQuestion', () => {
  it.each([
    ['spending_on', 'expense', 'periodic', 'year', 'all_time'],
    ['income', 'income', 'periodic', 'month', 'last_12_months'],
    ['savings', 'net', 'periodic', 'month', 'last_12_months'],
    ['free', 'expense', 'periodic', 'month', 'last_12_months'],
  ] as const)('%s: %s, %s, %s, %s', (id, measure, display, period, range) => {
    expect(form(id)).toMatchObject({ measure, display, period, range });
  });

  it('project: the expense total since the start', () => {
    expect(form('project')).toMatchObject({
      measure: 'expense',
      display: 'total',
      range: 'all_time',
    });
  });

  it('where: expenses broken down by the 8 first parent categories over 12 months', () => {
    expect(form('where')).toMatchObject({
      measure: 'expense',
      display: 'breakdown',
      breakdownBy: 'parent_category',
      breakdownLimit: 8,
      range: 'last_12_months',
    });
  });

  it('pre-fills the title from the question default title, and nothing else is selected', () => {
    expect(form('income').title).toBe('t:reports.questions.income.defaultTitle');
    expect(form('where')).toMatchObject({
      tags: [],
      accountIds: [],
      categoryIds: [],
      homepage: false,
    });
  });

  it('gives forms reportSchema accepts, and scopedReportSchema only with a scope when needed', () => {
    for (const q of REPORT_QUESTIONS) {
      const f = formForQuestion(q.id, t);
      expect(reportSchema.safeParse(f).success).toBe(true);
      if (q.needsScope) {
        expect(scopedReportSchema.safeParse(f).success).toBe(false);
        expect(scopedReportSchema.safeParse({ ...f, tags: ['x'] }).success).toBe(true);
      }
    }
  });
});
