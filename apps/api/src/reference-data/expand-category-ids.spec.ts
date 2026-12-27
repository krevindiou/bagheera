import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { vi } from 'vitest';
import { fakeSelect } from '../test-support/fake-select.js';
import { expandCategoryIds } from './expand-category-ids.js';

describe('expandCategoryIds', () => {
  it('reads nothing for an empty selection', async () => {
    const select = vi.fn();
    expect(await expandCategoryIds({ select } as unknown as NodePgDatabase, [])).toEqual([]);
    expect(select).not.toHaveBeenCalled();
  });

  it('returns each category found once', async () => {
    const rows = [{ id: 'parent' }, { id: 'child' }, { id: 'parent' }];
    const db = {
      select: vi.fn().mockReturnValue(fakeSelect(rows, 'where')),
    } as unknown as NodePgDatabase;
    expect(await expandCategoryIds(db, ['parent'])).toEqual(['parent', 'child']);
  });
});
