import { inArray, or } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { category } from '../db/schema/index.js';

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
