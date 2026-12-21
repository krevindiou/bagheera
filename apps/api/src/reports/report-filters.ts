import { gte, inArray, isNotNull, isNull, lte, ne, notInArray, or, SQL } from 'drizzle-orm';
import { ilikeContains } from '../common/like-pattern.js';
import { operation } from '../db/schema/index.js';
import { OPENING_BALANCE_PAYMENT_METHOD_ID } from '../operations/entry-rules.js';
import { hasAnyTag } from '../operations/tag-filter.js';
import type { ReportScope } from './report-scope.js';

// Operation filters shared by every report aggregation. A range whose `from`
// passed its `to` simply matches nothing.
export function reportOperationConditions(scope: ReportScope): SQL[] {
  const conditions: SQL[] = [
    inArray(operation.accountId, scope.accountIds),
    // A transfer between two of the report's accounts moves money without
    // spending or earning it; one to an account outside them still counts.
    or(
      isNull(operation.transferAccountId),
      notInArray(operation.transferAccountId, scope.accountIds),
    )!,
    // An opening balance is money the account already held, not earned or
    // spent in its period.
    ne(operation.paymentMethodId, OPENING_BALANCE_PAYMENT_METHOD_ID),
    // `to` never passes the member's today: operations entered ahead of time
    // are plans, so they wait for their day, as on the dashboard.
    lte(operation.valueDate, scope.to),
  ];
  if (scope.from) {
    conditions.push(gte(operation.valueDate, scope.from));
  }
  if (scope.measure === 'expense') {
    conditions.push(isNotNull(operation.debit));
  } else if (scope.measure === 'income') {
    conditions.push(isNotNull(operation.credit));
  }
  if (scope.categoryIds.length > 0) {
    conditions.push(inArray(operation.categoryId, scope.categoryIds));
  }
  if (scope.tags.length > 0) {
    conditions.push(hasAnyTag(scope.tags));
  }
  if (scope.thirdParty) {
    conditions.push(ilikeContains(operation.thirdParty, scope.thirdParty));
  }
  return conditions;
}
