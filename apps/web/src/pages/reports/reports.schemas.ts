import {
  FIELD_LIMITS,
  REPORT_BREAKDOWN_LIMIT,
  REPORT_BREAKDOWNS,
  REPORT_DISPLAYS,
  REPORT_MEASURES,
  REPORT_PERIODS,
  REPORT_RANGES,
} from '@bagheera/reference-data';
import { z } from 'zod';
import { valueDateSchema } from '../operations/operations.schemas';

const optionalDate = z.preprocess(
  (value) => (value === '' ? undefined : value),
  valueDateSchema.optional(),
);

// Field rules mirror ReportDefinitionDto: the period only matters to the
// periodic and cumulative displays, the breakdown fields to the breakdown one
// (checked only then, like the API's ValidateIf, so a stale hidden value never
// blocks the form). Custom messages are i18n keys.
export const reportSchema = z
  .object({
    title: z.string().trim().min(1).max(FIELD_LIMITS.REPORT_TITLE, 'tooLong'),
    homepage: z.boolean(),
    measure: z.enum(REPORT_MEASURES),
    display: z.enum(REPORT_DISPLAYS),
    period: z.enum(REPORT_PERIODS).optional(),
    breakdownBy: z.enum(REPORT_BREAKDOWNS).optional(),
    breakdownLimit: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.number().optional(),
    ),
    range: z.enum(REPORT_RANGES),
    dateFrom: optionalDate,
    dateTo: optionalDate,
    thirdParty: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.string().max(FIELD_LIMITS.REPORT_THIRD_PARTIES).optional(),
    ),
    tags: z.array(z.string()),
    accountIds: z.array(z.string()),
    categoryIds: z.array(z.string()),
  })
  .superRefine((value, ctx) => {
    const requireField = (path: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message: 'reports.validation.required' });
    if ((value.display === 'periodic' || value.display === 'cumulative') && !value.period) {
      requireField('period');
    }
    if (value.display === 'breakdown') {
      if (!value.breakdownBy) requireField('breakdownBy');
      const limit = value.breakdownLimit;
      if (
        limit === undefined ||
        !Number.isInteger(limit) ||
        limit < REPORT_BREAKDOWN_LIMIT.MIN ||
        limit > REPORT_BREAKDOWN_LIMIT.MAX
      ) {
        requireField('breakdownLimit');
      }
      if (value.measure === 'net') {
        ctx.addIssue({
          code: 'custom',
          path: ['measure'],
          message: 'reports.validation.breakdownNet',
        });
      }
    }
    if (value.range === 'custom' && !value.dateFrom) requireField('dateFrom');
    // Mirrors the API's IsOnOrAfter.
    if (value.dateFrom && value.dateTo && value.dateTo < value.dateFrom) {
      ctx.addIssue({
        code: 'custom',
        path: ['dateTo'],
        message: 'reports.validation.dateOrder',
      });
    }
  });
export type ReportForm = z.infer<typeof reportSchema>;

// What the editor validates a report created from a question that needs a
// scope (reportQuestions): the question is not stored, so editing keeps
// reportSchema.
export const scopedReportSchema = reportSchema.superRefine((value, ctx) => {
  if (!value.tags.length && !value.categoryIds.length && !value.thirdParty?.trim()) {
    ctx.addIssue({
      code: 'custom',
      path: ['tags'],
      message: 'reports.validation.scopeRequired',
    });
  }
});
