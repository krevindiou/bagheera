import { eq, gte, isNull, lte, ne, notInArray, or, SQL, inArray } from 'drizzle-orm';
import { ilikeContains } from '../common/like-pattern.js';
import { operation, report } from '../db/schema/index.js';
import { OPENING_BALANCE_PAYMENT_METHOD_ID } from '../operations/entry-rules.js';
import { hasAnyTag } from '../operations/tag-filter.js';

// Operation filters shared by every report aggregation, scoped to
// `accountIds`.
export function reportOperationConditions(
  rpt: Pick<
    typeof report.$inferSelect,
    'valueDateStart' | 'valueDateEnd' | 'thirdParties' | 'reconciledOnly' | 'tags'
  >,
  accountIds: string[],
  // The member's calendar day: operations entered ahead of time are plans,
  // so they wait for their day, as on the dashboard.
  today: string,
  // Empty = no category filter.
  categoryIds: string[] = [],
): SQL[] {
  const conditions: SQL[] = [
    inArray(operation.accountId, accountIds),
    // A transfer between two of the report's accounts moves money without
    // spending or earning it; one to an account outside them still counts.
    or(isNull(operation.transferAccountId), notInArray(operation.transferAccountId, accountIds))!,
    // An opening balance is money the account already held, not earned or
    // spent in its period.
    ne(operation.paymentMethodId, OPENING_BALANCE_PAYMENT_METHOD_ID),
    lte(operation.valueDate, today),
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
