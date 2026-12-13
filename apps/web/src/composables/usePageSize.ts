import { ref, type Ref } from 'vue';
import { PAGE_SIZE, PAGE_SIZE_OPTIONS, type PageSize } from '@bagheera/reference-data';

const STORAGE_KEY = 'bagheera.pageSize';

function isPageSize(value: number): value is PageSize {
  return (PAGE_SIZE_OPTIONS as readonly number[]).includes(value);
}

function getStoredPageSize(): PageSize {
  try {
    const value = Number(localStorage.getItem(STORAGE_KEY));
    return isPageSize(value) ? value : PAGE_SIZE;
  } catch {
    // Blocked storage.
    return PAGE_SIZE;
  }
}

/**
 * The rows per page the member picked on this browser, one choice shared
 * by every paginated list and read again by each list as it mounts.
 * Changing it keeps the first row shown on the page that now holds it.
 */
export function usePageSize(page: Ref<number>) {
  const pageSize = ref<PageSize>(getStoredPageSize());

  function setPageSize(size: number) {
    if (!isPageSize(size) || size === pageSize.value) return;
    page.value = Math.floor(((page.value - 1) * pageSize.value) / size) + 1;
    pageSize.value = size;
    try {
      localStorage.setItem(STORAGE_KEY, String(size));
    } catch {
      // Storage blocked — the choice just won't survive a reload.
    }
  }

  return { pageSize, setPageSize };
}
