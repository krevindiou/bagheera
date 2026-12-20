import { eq, gte, isNull, lte, notInArray, or, SQL, inArray } from 'drizzle-orm';
import { ilikeContains } from '../common/like-pattern.js';
import { operation, report } from '../db/schema/index.js';
import { hasAnyTag } from '../operations/tag-filter.js';

// Operation filters shared by every report aggregation, scoped to
// `accountIds`.
export function reportOperationConditions(
  rpt: Pick<
    typeof report.$inferSelect,
    'valueDateStart' | 'valueDateEnd' | 'thirdParties' | 'reconciledOnly' | 'tags'
  >,
  accountIds: string[],
  // Empty = no category filter.
  categoryIds: string[] = [],
): SQL[] {
  const conditions: SQL[] = [
    inArray(operation.accountId, accountIds),
    // A transfer between two of the report's accounts moves money without
    // spending or earning it; one to an account outside them still counts.
    or(isNull(operation.transferAccountId), notInArray(operation.transferAccountId, accountIds))!,
  ];
  if (rpt.valueDateStart) {
    conditions.push(gte(operation.valueDate, rpt.valueDateStart));
  }
  if (rpt.valueDateEnd) {
    conditions.push(lte(operation.valueDate, rpt.valueDateEnd));
  }
  if (rpt.thirdParties) {
    conditions.push(ilikeContains(operation.thirdParty, rpt.thirdParties));
  }
  if (rpt.reconciledOnly) {
    conditions.push(eq(operation.reconciled, true));
  }
  if (categoryIds.length > 0) {
    conditions.push(inArray(operation.categoryId, categoryIds));
  }
  if (rpt.tags.length > 0) {
    conditions.push(hasAnyTag(rpt.tags));
  }
  return conditions;
}
