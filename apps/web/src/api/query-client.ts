import { QueryCache, QueryClient } from '@tanstack/vue-query';
import { useToast } from '../composables/useToast';
import { i18n } from '../i18n';

// Lists that mutations already invalidate (accounts, banks, ...) don't need
// a refetch on every mount; queries fed by server-side background work opt
// out with `staleTime: 0`.
export const DEFAULT_STALE_TIME_MS = 30_000;

// Pages keep the data they have when a refetch fails, so this says it may be
// out of date; with no data, the page shows its own error. One notice covers
// queries failing together.
function notifyStaleData(_error: unknown, query: { state: { data: unknown } }) {
  if (query.state.data === undefined) return;
  const { toasts, push } = useToast();
  const text = i18n.global.t('common.refreshError');
  if (!toasts.some((toast) => toast.text === text)) push(text, 'error');
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: notifyStaleData }),
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: DEFAULT_STALE_TIME_MS,
    },
  },
});
