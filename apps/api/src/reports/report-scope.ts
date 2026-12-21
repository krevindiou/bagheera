import type { ReportMeasure } from '@bagheera/reference-data';
import { inArray, or } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { memberToday } from '../common/member-today.js';
import { category } from '../db/schema/index.js';
import { MemberId } from '../security/ids.js';
import { effectiveAccounts } from './effective-accounts.js';
import type { ReportDefinition } from './report-definition.js';
import { resolveRange } from './report-range.js';

// The operations a report covers, as concrete ids and days.
// Empty `categoryIds` / `tags` = no such filter; `from` null = no lower bound.
export interface ReportScope {
  accountIds: string[];
  categoryIds: string[];
  tags: string[];
  thirdParty: string | null;
  from: string | null;
  to: string;
  today: string;
  measure: ReportMeasure;
}

// The given categories that exist, plus every child of a given parent.
export async function expandCategoryIds(db: NodePgDatabase, ids: string[]): Promise<string[]> {
  if (ids.length === 0) {
    return [];
  }
  const rows = await db
    .select({ id: category.id })
    .from(category)
    .where(or(inArray(category.id, ids), inArray(category.parentId, ids)));
  return [...new Set(rows.map((row) => row.id))];
}

// Null when no account or no selected category is left: the report matches
// nothing.
export async function resolveScope(
  db: NodePgDatabase,
  def: ReportDefinition,
  memberId: MemberId,
  now: Date = new Date(),
): Promise<ReportScope | null> {
  const accounts = await effectiveAccounts(db, def.accountIds, memberId);
  if (accounts.length === 0) {
    return null;
  }
  const [categoryIds, today] = await Promise.all([
    expandCategoryIds(db, def.categoryIds),
    memberToday(db, memberId, now),
  ]);
  // A selection whose categories are all unknown must not widen to every one.
  if (def.categoryIds.length > 0 && categoryIds.length === 0) {
    return null;
  }
  const { from, to } = resolveRange(def.range, today, def.dateFrom, def.dateTo);
  return {
    accountIds: accounts.map((acc) => acc.id),
    categoryIds,
    tags: def.tags,
    thirdParty: def.thirdParty,
    from,
    to,
    today,
    measure: def.measure,
  };
}
