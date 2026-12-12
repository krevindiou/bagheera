import { sql } from 'drizzle-orm';
import {
  boolean,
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
import { FIELD_LIMITS } from '@bagheera/reference-data';
import { account } from './account.js';
import { category } from './category.js';
import { uuidPk } from './id.js';
import { member } from './member.js';
import { dataGroupingEnum, periodGroupingEnum, reportTypeEnum } from './enums.js';

export const report = pgTable(
  'report',
  {
    id: uuidPk(),
    memberId: uuid('member_id')
      .notNull()
      .references(() => member.id),
    type: reportTypeEnum('type').notNull(),
    title: varchar('title', { length: FIELD_LIMITS.REPORT_TITLE }).notNull(),
    homepage: boolean('homepage').notNull().default(false),
    valueDateStart: date('value_date_start'),
    valueDateEnd: date('value_date_end'),
    thirdParties: varchar('third_parties', { length: FIELD_LIMITS.REPORT_THIRD_PARTIES }),
    reconciledOnly: boolean('reconciled_only'),
    // Operations bearing any of these tags; empty = no tag filter.
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    // Required for every report type — a 'distribution' report ranks *within*
    // each period (defaulting to 'all', a single whole-range bucket) rather
    // than needing no time axis at all.
    periodGrouping: periodGroupingEnum('period_grouping').notNull(),
    // The next two are set for 'distribution' only.
    dataGrouping: dataGroupingEnum('data_grouping'),
    significantResultsNumber: integer('significant_results_number'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index('report_member_id_idx').on(table.memberId)],
);

// Replaced wholesale on save.
export const reportAccount = pgTable(
  'report_account',
  {
    reportId: uuid('report_id')
      .notNull()
      .references(() => report.id),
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
      .references(() => report.id),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => category.id),
  },
  (table) => [primaryKey({ columns: [table.reportId, table.categoryId] })],
);
