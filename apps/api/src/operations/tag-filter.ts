import { sql, type SQL } from 'drizzle-orm';
import { operation } from '../db/schema/index.js';

// An operation bearing any of `tags`, compared case-insensitively: the
// operation search's and the reports' tag filter.
export function hasAnyTag(tags: string[]): SQL {
  const wanted = sql.join(
    tags.map((tag) => sql`lower(${tag})`),
    sql`, `,
  );
  return sql`exists (select 1 from unnest(${operation.tags}) as tag where lower(tag) in (${wanted}))`;
}
