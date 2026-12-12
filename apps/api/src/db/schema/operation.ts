import { sql } from 'drizzle-orm';
import {
  AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { FIELD_LIMITS } from '@bagheera/reference-data';
import { MinorUnits } from '../../common/money.js';
import { thirdPartyKeyOf } from '../../common/third-party-key.js';
import { account } from './account.js';
import { category } from './category.js';
import { uuidPk } from './id.js';
import { paymentMethod } from './payment-method.js';
import { scheduler } from './scheduler.js';

// Money columns are integers scaled by 10,000 (four decimal places).
export const operation = pgTable(
  'operation',
  {
    id: uuidPk(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => account.id),
    // Set on scheduler-generated occurrences.
    schedulerId: uuid('scheduler_id').references(() => scheduler.id),
    // Mirror of a transfer pair; nullable + unique so at most one operation
    // points back to any given counterpart.
    transferOperationId: uuid('transfer_operation_id').references((): AnyPgColumn => operation.id),
    transferAccountId: uuid('transfer_account_id').references(() => account.id),
    categoryId: uuid('category_id').references(() => category.id),
    paymentMethodId: uuid('payment_method_id')
      .notNull()
      .references(() => paymentMethod.id),
    thirdParty: varchar('third_party', { length: FIELD_LIMITS.THIRD_PARTY }).notNull(),
    // The label of the bank file the operation was imported from, so a later
    // import of the same row is recognised whatever the third party became.
    sourceLabel: varchar('source_label', { length: FIELD_LIMITS.SOURCE_LABEL }),
    // The identifier the bank gave the imported row, to recognise it in a
    // later import; not unique, since banks do reuse them.
    bankReference: varchar('bank_reference', { length: FIELD_LIMITS.BANK_REFERENCE }),
    debit: bigint('debit', { mode: 'number' }).$type<MinorUnits>(),
    credit: bigint('credit', { mode: 'number' }).$type<MinorUnits>(),
    valueDate: date('value_date').notNull().defaultNow(),
    reconciled: boolean('reconciled').notNull().default(false),
    notes: text('notes').notNull().default(''),
    // Free labels grouping operations across categories ("kitchen
    // renovation 2026"); compared case-insensitively.
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('operation_transfer_operation_id_unique').on(table.transferOperationId),
    index('operation_account_id_value_date_idx').on(
      table.accountId,
      table.valueDate.desc(),
      table.createdAt.desc(),
      table.id.desc(),
    ),
    // What the import looks a third party up by (see import.history.ts); the
    // account id leads, as every lookup is scoped to accounts.
    index('operation_account_id_third_party_key_idx').on(
      table.accountId,
      thirdPartyKeyOf(table.thirdParty),
    ),
    // Serves the "contains" ILIKE on the payee (autocomplete, search), which a
    // btree can't: it would otherwise read every operation to find the matches.
    index('operation_third_party_trgm_idx').using('gin', table.thirdParty.op('gin_trgm_ops')),
    index('operation_scheduler_id_value_date_idx')
      .on(table.schedulerId, table.valueDate)
      .where(sql`${table.schedulerId} is not null`),
    index('operation_account_id_bank_reference_idx')
      .on(table.accountId, table.bankReference)
      .where(sql`${table.bankReference} is not null`),
    index('operation_transfer_account_id_idx')
      .on(table.transferAccountId)
      .where(sql`${table.transferAccountId} is not null`),
    check(
      'operation_debit_credit_exclusive',
      sql`(${table.debit} is null) <> (${table.credit} is null)`,
    ),
  ],
);
