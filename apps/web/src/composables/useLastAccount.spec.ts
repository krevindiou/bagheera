import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLastAccount } from './useLastAccount';

describe('useLastAccount', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('remembers the last account across calls', () => {
    expect(useLastAccount().lastAccountId.value).toBeNull();
    useLastAccount().remember('a1');
    expect(useLastAccount().lastAccountId.value).toBe('a1');
    expect(localStorage.getItem('bagheera.lastAccountId')).toBe('a1');
  });

  it('still answers when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    const { lastAccountId, remember } = useLastAccount();
    expect(lastAccountId.value).toBeNull();
    remember('a2');
    expect(lastAccountId.value).toBe('a2');
  });
});
