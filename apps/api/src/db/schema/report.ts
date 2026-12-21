import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { FIELD_LIMITS, REPORT_BREAKDOWN_LIMIT } from '@bagheera/reference-data';
import { account } from './account.js';
import { category } from './category.js';
import { uuidPk } from './id.js';
import { member } from './member.js';
import {
  reportBreakdownEnum,
  reportDisplayEnum,
  reportMeasureEnum,
  reportPeriodEnum,
  reportRangeEnum,
} from './enums.js';

export const report = pgTable(
  'report',
  {
    id: uuidPk(),
    memberId: uuid('member_id')
      .notNull()
      .references(() => member.id),
    title: varchar('title', { length: FIELD_LIMITS.REPORT_TITLE }).notNull(),
    measure: reportMeasureEnum('measure').notNull(),
    display: reportDisplayEnum('display').notNull(),
    // Set for the 'periodic' and 'cumulative' displays only.
    period: reportPeriodEnum('period'),
    // Both set for the 'breakdown' display only.
    breakdownBy: reportBreakdownEnum('breakdown_by'),
    breakdownLimit: integer('breakdown_limit'),
    range: reportRangeEnum('range').notNull(),
    // Set for the 'custom' range only; no date_to = up to today.
    dateFrom: date('date_from'),
    dateTo: date('date_to'),
    thirdParty: varchar('third_party', { length: FIELD_LIMITS.REPORT_THIRD_PARTIES }),
    // Operations bearing any of these tags; empty = no tag filter.
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    homepage: boolean('homepage').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('report_member_id_idx').on(table.memberId),
    check(
      'report_period_required',
      sql`(${table.display} in ('periodic', 'cumulative')) = (${table.period} is not null)`,
    ),
    // `is not null` first: a null limit would make `between` null, and a
    // null check passes.
    check(
      'report_breakdown_required',
      sql`(${table.display} = 'breakdown') = (${table.breakdownBy} is not null and ${table.breakdownLimit} is not null and ${table.breakdownLimit} between ${sql.raw(String(REPORT_BREAKDOWN_LIMIT.MIN))} and ${sql.raw(String(REPORT_BREAKDOWN_LIMIT.MAX))})`,
    ),
    check(
      'report_breakdown_measure',
      sql`${table.display} <> 'breakdown' or ${table.measure} <> 'net'`,
    ),
    check('report_custom_range', sql`${table.range} <> 'custom' or ${table.dateFrom} is not null`),
    check(
      'report_date_order',
      sql`${table.dateTo} is null or ${table.dateFrom} is null or ${table.dateTo} >= ${table.dateFrom}`,
    ),
  ],
);

// Empty = every account. Replaced wholesale on save.
export const reportAccount = pgTable(
  'report_account',
  {
    reportId: uuid('report_id')
      .notNull()
      .references(() => report.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id')
      .notNull()
      .references(() => account.id),
  },
  (table) => [primaryKey({ columns: [table.reportId, table.accountId] })],
);

// Empty = every category. Replaced wholesale on save.
export const reportCategory = pgTable(
  'report_category',
  {
    reportId: uuid('report_id')
      .notNull()
      .references(() => report.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => category.id),
  },
  (table) => [primaryKey({ columns: [table.reportId, table.categoryId] })],
);

export type ReportRow = typeof report.$inferSelect;
