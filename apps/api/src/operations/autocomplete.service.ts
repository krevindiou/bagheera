import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { ilikeContains } from '../common/like-pattern.js';
import { MemberId } from '../security/ids.js';
import { DRIZZLE } from '../db/db.constants.js';
import { account, category, operation } from '../db/schema/index.js';
import { AutocompleteThirdPartyDto } from './dto/autocomplete-third-party.dto.js';
import { reachableAccountsOf } from '../security/reachable.js';
import { ThirdPartySuggestionDto } from './dto/operation-response.dto.js';

const MAX_SUGGESTIONS = 20;

export type ThirdPartySuggestion = ThirdPartySuggestionDto;

@Injectable()
export class OperationAutocompleteService {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}

  // Distinct third parties matching the given text (2+ chars), scoped to
  // the member's own operations across non-deleted banks/accounts (closed
  // ones included). Each returned category is the one used on the latest
  // (by value date, then id) operation bearing that name; a category whose
  // type doesn't match the requested type is dropped, the third party stays.
  // At most MAX_SUGGESTIONS, exact then prefix matches first: the form
  // prefills the category from an exact match, so the cut must never drop
  // it.
  async search(
    memberId: MemberId,
    dto: AutocompleteThirdPartyDto,
  ): Promise<ThirdPartySuggestion[]> {
    const lowerThirdParty = sql<string>`lower(${operation.thirdParty})`;

    const matches = this.db
      .selectDistinctOn([lowerThirdParty], {
        thirdParty: operation.thirdParty,
        categoryId: operation.categoryId,
        categoryType: category.type,
      })
      .from(operation)
      .innerJoin(account, eq(operation.accountId, account.id))
      .leftJoin(category, eq(operation.categoryId, category.id))
      .where(
        and(reachableAccountsOf(this.db, memberId), ilikeContains(operation.thirdParty, dto.q)),
      )
      .orderBy(lowerThirdParty, desc(operation.valueDate), desc(operation.id))
      .as('matches');

    const rows = await this.db
      .select()
      .from(matches)
      .orderBy(
        sql`lower(${matches.thirdParty}) = lower(${dto.q}) desc`,
        sql`starts_with(lower(${matches.thirdParty}), lower(${dto.q})) desc`,
        sql`lower(${matches.thirdParty})`,
      )
      .limit(MAX_SUGGESTIONS);

    return rows.map((row) => ({
      thirdParty: row.thirdParty,
      categoryId:
        dto.type && row.categoryType && row.categoryType !== dto.type ? null : row.categoryId,
    }));
  }

  // Every tag on the member's operations, same scope as search(), distinct
  // case-insensitively in alphabetical order. A tag spelled several ways
  // shows its spelling on the latest operation bearing it.
  async tags(memberId: MemberId): Promise<string[]> {
    const tagged = this.db
      .select({
        tag: sql<string>`unnest(${operation.tags})`.as('tag'),
        valueDate: operation.valueDate,
        id: operation.id,
      })
      .from(operation)
      .innerJoin(account, eq(operation.accountId, account.id))
      .where(and(reachableAccountsOf(this.db, memberId), sql`${operation.tags} <> '{}'`))
      .as('tagged');

    const lowerTag = sql`lower(${tagged.tag})`;
    const rows = await this.db
      .selectDistinctOn([lowerTag], { tag: tagged.tag })
      .from(tagged)
      .orderBy(lowerTag, desc(tagged.valueDate), desc(tagged.id));
    return rows.map((row) => row.tag);
  }
}
