import { QueryClient } from '@tanstack/vue-query';
import { useToast } from '../composables/useToast';
import { i18n } from '../i18n';

// Lists that mutations already invalidate (accounts, banks, ...) don't need
// a refetch on every mount; queries fed by server-side background work opt
// out with `staleTime: 0`.
export const DEFAULT_STALE_TIME_MS = 30_000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: DEFAULT_STALE_TIME_MS,
    },
  },
});

// Pages keep the data they have when a refetch fails, so a notice says it may
// be out of date, for as long as a page shows such data. With no data, the
// page shows its own error.
const { toasts, push, dismiss } = useToast();
let noticeId: number | undefined;
// The longest timer there is: the notice goes when the data is fresh, not by itself.
const NOTICE_DURATION_MS = 2 ** 31 - 1;
const queryCache = queryClient.getQueryCache();
queryCache.subscribe((event) => {
  const showsStaleData = queryCache
    .getAll()
    .some((q) => q.state.status === 'error' && q.state.data !== undefined && q.isActive());
  if (!showsStaleData) {
    if (noticeId !== undefined) dismiss(noticeId);
    noticeId = undefined;
  } else if (
    event.type === 'updated' &&
    event.action.type === 'error' &&
    !toasts.some((toast) => toast.id === noticeId)
  ) {
    // Not an error toast: those go with the next success, whatever it is about.
    noticeId = push(i18n.global.t('common.refreshError'), 'info', NOTICE_DURATION_MS);
  }
});
