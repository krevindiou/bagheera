import { AnyPgColumn, pgTable, uuid, varchar } from 'drizzle-orm/pg-core';
import { entryTypeEnum } from './enums.js';
import { uuidPk } from './id.js';

// Two-level hierarchy.
export const category = pgTable('category', {
  id: uuidPk(),
  parentId: uuid('parent_id').references((): AnyPgColumn => category.id),
  type: entryTypeEnum('type').notNull(),
  name: varchar('name', { length: 32 }).notNull(),
});
