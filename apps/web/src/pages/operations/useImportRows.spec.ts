import { describe, expect, it } from 'vitest';
import { nextTick, ref } from 'vue';
import { INITIAL_DRAFT, type ImportDraft } from './importDraft';
import { useImportRows } from './useImportRows';

const rowEdits = { categoryOf: () => '', transferAccountOf: () => null };

describe('useImportRows', () => {
  it('shows no rows before a preview', () => {
    const rows = useImportRows(ref<ImportDraft>(INITIAL_DRAFT), rowEdits, ref(0));

    expect(rows.filterCounts.value).toEqual({
      all: 0,
      import: 0,
      uncategorized: 0,
      skipped: 0,
      invalid: 0,
    });
    expect(rows.pageRows.value).toEqual([]);
  });

  it('starts the filter, the page and the row edited over when the view is reset', async () => {
    const viewReset = ref(0);
    const rows = useImportRows(ref<ImportDraft>(INITIAL_DRAFT), rowEdits, viewReset);
    rows.filter.value = 'invalid';
    await nextTick();
    rows.page.value = 3;
    rows.editingLine.value = 4;

    viewReset.value++;
    await nextTick();

    expect([rows.filter.value, rows.page.value, rows.editingLine.value]).toEqual(['all', 1, null]);
  });
});
