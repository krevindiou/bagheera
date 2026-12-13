import { ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePageSize } from './usePageSize';

describe('usePageSize', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defaults to 20 when nothing is stored', () => {
    expect(usePageSize(ref(1)).pageSize.value).toBe(20);
  });

  it('reads the stored size', () => {
    localStorage.setItem('bagheera.pageSize', '50');
    expect(usePageSize(ref(1)).pageSize.value).toBe(50);
  });

  it.each(['30', 'abc', '0'])('falls back to 20 on a stored %s without rewriting it', (stored) => {
    localStorage.setItem('bagheera.pageSize', stored);
    expect(usePageSize(ref(1)).pageSize.value).toBe(20);
    expect(localStorage.getItem('bagheera.pageSize')).toBe(stored);
  });

  it('defaults to 20 and still switches when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    const { pageSize, setPageSize } = usePageSize(ref(1));
    expect(pageSize.value).toBe(20);
    setPageSize(50);
    expect(pageSize.value).toBe(50);
  });

  it('stores a new size and keeps the first row shown in view', () => {
    // Page 3 of 20 starts at row 41, which is on page 1 of 50.
    const page = ref(3);
    const { pageSize, setPageSize } = usePageSize(page);
    setPageSize(50);
    expect(pageSize.value).toBe(50);
    expect(page.value).toBe(1);
    expect(localStorage.getItem('bagheera.pageSize')).toBe('50');
  });

  it('moves to the page holding the first row when shrinking', () => {
    // Page 2 of 100 starts at row 101, which is on page 6 of 20.
    localStorage.setItem('bagheera.pageSize', '100');
    const page = ref(2);
    usePageSize(page).setPageSize(20);
    expect(page.value).toBe(6);
  });

  it('ignores a size outside the options', () => {
    const page = ref(3);
    const { pageSize, setPageSize } = usePageSize(page);
    setPageSize(30);
    expect(pageSize.value).toBe(20);
    expect(page.value).toBe(3);
    expect(localStorage.getItem('bagheera.pageSize')).toBeNull();
  });
});
