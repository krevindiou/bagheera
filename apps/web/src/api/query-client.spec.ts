import { QueryObserver } from '@tanstack/vue-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '../composables/useToast';
import { DEFAULT_STALE_TIME_MS, queryClient } from './query-client';

const NOTICE = "Some data couldn't be refreshed and may be out of date.";

describe('queryClient', () => {
  it('keeps fetched data fresh for the default stale time', () => {
    expect(DEFAULT_STALE_TIME_MS).toBeGreaterThan(0);
    expect(queryClient.getDefaultOptions().queries?.staleTime).toBe(DEFAULT_STALE_TIME_MS);
  });
});

describe('stale data notice', () => {
  const leavers: (() => void)[] = [];
  const texts = () => useToast().toasts.map((toast) => toast.text);
  // The cache tells its subscribers in a later task.
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  // A page showing `key`, fetched once; returns how to leave it.
  async function show(key: string, queryFn: () => Promise<unknown>) {
    const observer = new QueryObserver(queryClient, { queryKey: [key], queryFn, retry: false });
    const leave = observer.subscribe(() => {});
    leavers.push(leave);
    await vi.waitFor(() => {
      const state = queryClient.getQueryState([key]);
      expect(state?.status).not.toBe('pending');
      expect(state?.fetchStatus).toBe('idle');
    });
    return leave;
  }

  const loadedThenDown = () =>
    vi.fn().mockResolvedValueOnce(1).mockRejectedValue(new Error('down'));

  async function refetch() {
    await queryClient.invalidateQueries();
    await settle();
  }

  afterEach(async () => {
    for (const leave of leavers.splice(0)) leave();
    queryClient.clear();
    await settle();
    expect(texts()).toEqual([]);
  });

  it('shows once for several failed refetches, until all succeed', async () => {
    const a = loadedThenDown();
    const b = loadedThenDown();
    await show('a', a);
    await show('b', b);
    await refetch();
    expect(texts()).toEqual([NOTICE]);

    a.mockResolvedValue(2);
    await refetch();
    expect(texts()).toEqual([NOTICE]);

    b.mockResolvedValue(2);
    await refetch();
    expect(texts()).toEqual([]);
  });

  it('outlives the success of an unrelated action', async () => {
    await show('a', loadedThenDown());
    await refetch();
    const { push, dismiss } = useToast();
    const success = push('Saved', 'success');
    expect(texts()).toEqual([NOTICE, 'Saved']);
    dismiss(success);
  });

  it('goes once the page is left', async () => {
    const leave = await show('a', loadedThenDown());
    await refetch();
    expect(texts()).toEqual([NOTICE]);

    leave();
    await settle();
    expect(texts()).toEqual([]);
  });

  it('comes back when closed and the next refetch fails too', async () => {
    await show('a', loadedThenDown());
    await refetch();
    useToast().dismiss(useToast().toasts[0].id);
    await refetch();
    expect(texts()).toEqual([NOTICE]);
  });

  it('ignores a failure no page shows, such as a deleted report left behind', async () => {
    let fail!: (error: Error) => void;
    const queryFn = vi
      .fn()
      .mockResolvedValueOnce(1)
      .mockImplementation(() => new Promise((_, reject) => (fail = reject)));
    const leave = await show('a', queryFn);
    const reload = queryClient.invalidateQueries();
    await vi.waitFor(() => expect(queryFn).toHaveBeenCalledTimes(2));
    leave();
    fail(new Error('gone'));
    await reload;
    await settle();
    expect(queryClient.getQueryState(['a'])?.status).toBe('error');
    expect(texts()).toEqual([]);
  });

  it('leaves a first load that fails to the page', async () => {
    await show('a', vi.fn().mockRejectedValue(new Error('down')));
    await settle();
    expect(texts()).toEqual([]);
  });
});
