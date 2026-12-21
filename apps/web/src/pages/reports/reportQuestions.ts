import { REPORT_BREAKDOWN_LIMIT } from '@bagheera/reference-data';
import type { ReportForm } from './reports.schemas';

export type ReportQuestionId = 'spending_on' | 'income' | 'savings' | 'where' | 'project' | 'free';

type Translate = (key: string) => string;

// A starting point for a new report; the question itself is not stored.
// `needsScope` ones are only useful once narrowed to a tag, a category or a
// third party.
export interface ReportQuestion {
  id: ReportQuestionId;
  defaults: Omit<ReportForm, 'title'>;
  needsScope: boolean;
}

const common: Omit<ReportForm, 'title' | 'measure' | 'display' | 'range'> = {
  homepage: false,
  period: 'month',
  breakdownBy: 'parent_category',
  breakdownLimit: REPORT_BREAKDOWN_LIMIT.DEFAULT,
  tags: [],
  accountIds: [],
  categoryIds: [],
};

export const REPORT_QUESTIONS: readonly ReportQuestion[] = [
  {
    id: 'spending_on',
    needsScope: true,
    defaults: {
      ...common,
      measure: 'expense',
      display: 'periodic',
      period: 'year',
      range: 'all_time',
    },
  },
  {
    id: 'income',
    needsScope: false,
    defaults: { ...common, measure: 'income', display: 'periodic', range: 'last_12_months' },
  },
  {
    id: 'savings',
    needsScope: false,
    defaults: { ...common, measure: 'net', display: 'periodic', range: 'last_12_months' },
  },
  {
    id: 'where',
    needsScope: false,
    defaults: { ...common, measure: 'expense', display: 'breakdown', range: 'last_12_months' },
  },
  {
    id: 'project',
    needsScope: true,
    defaults: { ...common, measure: 'expense', display: 'total', range: 'all_time' },
  },
  {
    id: 'free',
    needsScope: false,
    defaults: { ...common, measure: 'expense', display: 'periodic', range: 'last_12_months' },
  },
];

export function formForQuestion(id: ReportQuestionId, t: Translate): ReportForm {
  const question = REPORT_QUESTIONS.find((q) => q.id === id)!;
  return {
    ...structuredClone(question.defaults),
    title: t(`reports.questions.${id}.defaultTitle`),
  };
}
