import { computed, ref, watch, type Ref } from 'vue';
import type { PreviewRow } from './import.types';
import { isUncategorized, type ImportDraft, type RowEdits } from './importDraft';

export type RowFilter = 'all' | PreviewRow['status'] | 'uncategorized';

export const ROW_FILTERS: RowFilter[] = ['all', 'import', 'uncategorized', 'skipped', 'invalid'];

export const PREVIEW_PAGE_SIZE = 50;

/**
 * Which rows of the preview the page shows: the filter, the page of that
 * filter, and the row being edited. A new file or preview (`viewReset`) starts
 * them over.
 */
export function useImportRows(
  draft: Readonly<Ref<ImportDraft>>,
  rowEdits: RowEdits,
  viewReset: Readonly<Ref<number>>,
) {
  const filter = ref<RowFilter>('all');
  const page = ref(1);
  const editingLine = ref<number | null>(null);

  watch(filter, () => {
    page.value = 1;
  });

  watch(viewReset, () => {
    filter.value = 'all';
    page.value = 1;
    editingLine.value = null;
  });

  const preview = computed(() => draft.value.preview);
  const uncategorized = (row: PreviewRow) => isUncategorized(draft.value, row, rowEdits);

  const filterCounts = computed<Record<RowFilter, number>>(() => {
    const rows = preview.value?.rows ?? [];
    return {
      all: rows.length,
      import: preview.value?.importCount ?? 0,
      uncategorized: rows.filter(uncategorized).length,
      skipped: preview.value?.skippedCount ?? 0,
      invalid: preview.value?.invalidCount ?? 0,
    };
  });

  const filteredRows = computed(() =>
    (preview.value?.rows ?? []).filter((row) => {
      if (filter.value === 'all') return true;
      return filter.value === 'uncategorized' ? uncategorized(row) : row.status === filter.value;
    }),
  );

  const pageRows = computed(() =>
    filteredRows.value.slice((page.value - 1) * PREVIEW_PAGE_SIZE, page.value * PREVIEW_PAGE_SIZE),
  );

  return { filter, page, editingLine, filterCounts, filteredRows, pageRows };
}
