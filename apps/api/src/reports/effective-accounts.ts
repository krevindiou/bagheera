import { and, inArray } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { account } from '../db/schema/index.js';
import { MemberId } from '../security/ids.js';
import { reachableAccountsOf } from '../security/reachable.js';

export interface EffectiveAccount {
  id: string;
  currency: string;
  name: string;
}

// The accounts feeding a report: the selected ones, or every reachable one
// when none is selected. A selection whose accounts were all deleted stays
// empty rather than widening to every account. The ids may come from the
// client (a preview): the reachable filter keeps other members' accounts out.
export function effectiveAccounts(
  db: NodePgDatabase,
  accountIds: string[],
  memberId: MemberId,
): Promise<EffectiveAccount[]> {
  const reachable = reachableAccountsOf(db, memberId);
  return db
    .select({ id: account.id, currency: account.currency, name: account.name })
    .from(account)
    .where(accountIds.length === 0 ? reachable : and(inArray(account.id, accountIds), reachable));
}
