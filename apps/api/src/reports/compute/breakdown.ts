import type { ReportBreakdown } from '@bagheera/reference-data';
import { and, eq, sql, SQL } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { alias, type PgSelect } from 'drizzle-orm/pg-core';
import { account, category, operation, paymentMethod } from '../../db/schema/index.js';
import { reportOperationConditions } from '../report-filters.js';
import type { BreakdownItem, DisplayResult } from '../report-result.js';
import type { ReportScope } from '../report-scope.js';
import { measureSum } from './measure-sum.js';

const parent = alias(category, 'parent');

// Each breakdown's item key (text; null = uncategorized) and label.
const GROUPS: Record<ReportBreakdown, { key: SQL; label: SQL }> = {
  parent_category: {
    key: sql`coalesce(${parent.id}, ${category.id})::text`,
    label: sql`coalesce(${parent.name}, ${category.name})`,
  },
  category: { key: sql`${category.id}::text`, label: sql`${category.name}` },
  // An empty third party is an item of its own, which the web names.
  third_party: {
    key: sql`${operation.thirdParty}`,
    label: sql`nullif(${operation.thirdParty}, '')`,
  },
  payment_method: { key: sql`${paymentMethod.id}::text`, label: sql`${paymentMethod.name}` },
  account: { key: sql`${account.id}::text`, label: sql`${account.name}` },
};

const KIND_ORDER = { item: 0, uncategorized: 1, rest: 2 };

type Row = {
  currency: string;
  key: string;
  label: string | null;
  kind: BreakdownItem['kind'];
  value: string;
  rank: number;
};

// A breakdown item's key: text, null for the uncategorized operations.
export function breakdownKey(breakdownBy: ReportBreakdown): SQL {
  return GROUPS[breakdownBy].key;
}

// The scope's operations joined to every table a breakdown key or label
// reads (one row per operation).
// Takes a dynamic select from `operation`.
export function withBreakdownJoins<T extends PgSelect>(query: T) {
  return query
    .innerJoin(account, eq(operation.accountId, account.id))
    .innerJoin(paymentMethod, eq(operation.paymentMethodId, paymentMethod.id))
    .leftJoin(category, eq(operation.categoryId, category.id))
    .leftJoin(parent, eq(category.parentId, parent.id));
}

// Each item's value and rank within its currency, ranked over the whole
// range. Ties go by label under ICU's root collation, then key.
function ranked(db: NodePgDatabase, scope: ReportScope, breakdownBy: ReportBreakdown): SQL {
  const group = GROUPS[breakdownBy];
  const grouped = withBreakdownJoins(
    db
      .select({
        currency: sql`${account.currency}`.as('currency'),
        key: sql`${group.key}`.as('key'),
        label: sql`${group.label}`.as('label'),
        value: sql`${measureSum(scope.measure)}`.as('value'),
      })
      .from(operation)
      .$dynamic(),
  )
    .where(and(...reportOperationConditions(scope)))
    .groupBy(account.currency, group.key, group.label);
  return sql`
    select currency, key, label, value, row_number() over (
      partition by currency, key is null
      order by value desc, label collate "und-x-icu", key
    ) as rank
    from (${grouped.getSQL()}) grouped`;
}

// The (currency, key) pairs of the items keeping their own row; every other
// keyed operation of the scope is in the rest.
export function topBreakdownKeys(
  db: NodePgDatabase,
  scope: ReportScope,
  breakdownBy: ReportBreakdown,
  limit: number,
): SQL {
  return sql`select currency, key from (${ranked(db, scope, breakdownBy)}) ranked
    where key is not null and rank <= ${limit}`;
}

// Ranked and capped in Postgres: the top `limit` items by value keep their
// own rows, the uncategorized operations (key null) one outside the ranking,
// and every other item sums into the rest.
export async function computeBreakdown(
  db: NodePgDatabase,
  scope: ReportScope,
  breakdownBy: ReportBreakdown,
  limit: number,
): Promise<DisplayResult[]> {
  const { rows } = await db.execute<Row>(sql`
    with ranked as (${ranked(db, scope, breakdownBy)})
    select currency,
      case when key is null then 'uncategorized' when rank <= ${limit} then key else 'rest' end as key,
      case when key is not null and rank <= ${limit} then label end as label,
      case when key is null then 'uncategorized' when rank <= ${limit} then 'item' else 'rest' end as kind,
      sum(value)::text as value,
      min(rank)::int as rank
    from ranked
    group by 1, 2, 3, 4
    order by 1`);

  const byCurrency = new Map<string, Row[]>();
  for (const row of rows) {
    byCurrency.set(row.currency, [...(byCurrency.get(row.currency) ?? []), row]);
  }
  return [...byCurrency].map(([currency, currencyRows]) => {
    const items: BreakdownItem[] = currencyRows
      .toSorted((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.rank - b.rank)
      .map((row) => ({ key: row.key, label: row.label, kind: row.kind, value: Number(row.value) }))
      .filter((item) => item.kind === 'item' || item.value !== 0);
    return {
      currency,
      figures: {
        total: items.reduce((acc, item) => acc + item.value, 0),
        biggest: items.find((item) => item.kind === 'item') ?? null,
      },
      items,
    };
  });
}
