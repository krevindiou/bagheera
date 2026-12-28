import { afterEach, describe, expect, it } from 'vitest';
import { useToast } from '../composables/useToast';
import { DEFAULT_STALE_TIME_MS, queryClient } from './query-client';

const NOTICE = "Couldn't refresh this page. What it shows may be out of date.";

describe('queryClient', () => {
  afterEach(() => {
    queryClient.clear();
    const { toasts, dismiss } = useToast();
    for (const toast of [...toasts]) dismiss(toast.id);
  });

  const failFetch = (queryKey: string[]) =>
    queryClient
      .fetchQuery({ queryKey, queryFn: () => Promise.reject(new Error('down')), staleTime: 0 })
      .catch(() => undefined);

  it('keeps fetched data fresh for the default stale time', () => {
    expect(DEFAULT_STALE_TIME_MS).toBeGreaterThan(0);
    expect(queryClient.getDefaultOptions().queries?.staleTime).toBe(DEFAULT_STALE_TIME_MS);
  });

  it('says once that data may be out of date when refetches fail', async () => {
    queryClient.setQueryData(['a'], 1);
    queryClient.setQueryData(['b'], 2);
    await Promise.all([failFetch(['a']), failFetch(['b'])]);
    expect(useToast().toasts.map((toast) => toast.text)).toEqual([NOTICE]);
  });

  it('leaves a first load that fails to the page', async () => {
    await failFetch(['a']);
    expect(useToast().toasts).toHaveLength(0);
  });
});
