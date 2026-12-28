import { computed, ref, watch, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query';
import { apiClient } from '../api/client';
import { queryKeys } from '../api/queryKeys';
import { unwrap } from '../api/unwrap';
import type { SearchCriteria } from '../domain/referenceData';
import { usePageQuery } from './usePageQuery';
import { usePageSize } from './usePageSize';
import { useStepBackToLastPage } from './useStepBackToLastPage';
import { useToast } from './useToast';

/**
 * An account's operations list, the search the server remembers for it
 * (GET /operations re-applies it; POST/DELETE /operations/search set and
 * clear it), and the search panel's state.
 *
 * "Active" is read from the cached page, not mirrored into a flag a watcher
 * could undo. The remembered criteria are restored once per account, on its
 * first load only, but the panel stays closed: the active-search banner
 * already says so, and an open panel would cover the list.
 *
 * Once this tab holds a search it pages through it by re-submitting its own
 * criteria rather than reading the server's remembered ones, which another
 * tab may have replaced since.
 */
export function useOperationSearch(accountId: Ref<string>) {
  const { t } = useI18n();
  const { push: toast } = useToast();
  const queryClient = useQueryClient();

  const page = usePageQuery();
  const { pageSize, setPageSize } = usePageSize(page);
  const panelOpen = ref(false);
  // What the panel's fields are hydrated with when it opens: the recalled
  // criteria on restore, or the last submitted ones after a search.
  const criteria = ref<SearchCriteria | undefined>(undefined);
  // The account whose remembered search has already been restored (or
  // superseded by one run here), so a later refetch never restores again.
  const restoredFor = ref<string | null>(null);
  // The search this tab shows, tied to its account so a stale one is never
  // sent for another. Null while the tab only follows the server's.
  const applied = ref<{ accountId: string; criteria: SearchCriteria } | null>(null);
  // The search being sent (null criteria: being cleared), so changes made
  // in a row build on each other rather than on the last one answered.
  const pending = ref<{ accountId: string; criteria: SearchCriteria | null } | null>(null);
  // Only the last search or clear sent may settle the tab's state.
  let sent = 0;

  watch(accountId, () => {
    panelOpen.value = false;
    criteria.value = undefined;
    applied.value = null;
    pending.value = null;
  });

  const query = useQuery({
    queryKey: computed(() =>
      queryKeys.operations.page(accountId.value, page.value, pageSize.value),
    ),
    queryFn: async () => {
      const own = applied.value?.accountId === accountId.value ? applied.value.criteria : null;
      if (!own) {
        return unwrap(
          await apiClient.GET('/operations', {
            params: {
              query: { accountId: accountId.value, page: page.value, pageSize: pageSize.value },
            },
          }),
        );
      }
      const data = unwrap(
        await apiClient.POST('/operations/search', {
          params: { query: { page: page.value, pageSize: pageSize.value } },
          body: { accountId: accountId.value, ...own },
        }),
      );
      return { ...data, active: true, criteria: own };
    },
    // Transfers from other accounts and the scheduler sweep add operations
    // here with no client-side event to invalidate on.
    staleTime: 0,
    // Paging keeps the current rows up until the next page lands, so the
    // table doesn't collapse into a loading line and scroll the page to
    // the top. Another account's rows are never carried over.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === accountId.value ? previous : undefined,
  });

  useStepBackToLastPage(page, () => query.data.value);

  const list = computed(
    () => query.data.value ?? { items: [], total: 0, page: 1, pageSize: pageSize.value },
  );
  const isPending = computed(() => query.isPending.value);
  const isActive = computed(() => query.data.value?.active ?? false);
  // Rows still filtered by a search since cleared must not pass for the whole
  // account when their reload fails.
  const isError = computed(
    () => query.isLoadingError.value || (query.isError.value && isActive.value && !criteria.value),
  );
  // The search the list stands for, or is about to: what quick filters
  // build on.
  const appliedCriteria = computed<SearchCriteria | undefined>(() => {
    if (pending.value?.accountId === accountId.value) return pending.value.criteria ?? undefined;
    return isActive.value ? criteria.value : undefined;
  });

  watch(
    () => query.data.value,
    (result) => {
      if (!result || restoredFor.value === accountId.value) return;
      restoredFor.value = accountId.value;
      if (result.active) {
        criteria.value = result.criteria;
        applied.value = { accountId: accountId.value, criteria: result.criteria };
      }
    },
    { immediate: true },
  );

  // Each request carries the account it was sent for: the member may have
  // moved to another account by the time it answers.
  type Sent = { accountId: string; pageSize: typeof pageSize.value; seq: number };
  const isLatest = (vars: Sent) => vars.seq === sent && vars.accountId === accountId.value;
  function settle(vars: Sent) {
    if (vars.seq === sent) pending.value = null;
  }

  const searchMutation = useMutation({
    mutationFn: async (vars: Sent & { criteria: SearchCriteria }) =>
      unwrap(
        await apiClient.POST('/operations/search', {
          params: { query: { page: 1, pageSize: vars.pageSize } },
          body: { accountId: vars.accountId, ...vars.criteria },
        }),
      ),
    onSuccess(data, vars) {
      if (vars.seq !== sent) return;
      // Cached pages from before the search would hide that it is active when
      // the member comes back to this account.
      if (!isLatest(vars)) {
        queryClient.removeQueries({ queryKey: queryKeys.operations.all(vars.accountId) });
      }
      // The search's first page, cached as the active search it now is.
      queryClient.setQueryData(queryKeys.operations.page(vars.accountId, 1, vars.pageSize), {
        ...data,
        active: true,
        criteria: vars.criteria,
      });
      if (!isLatest(vars)) return;
      restoredFor.value = vars.accountId;
      criteria.value = vars.criteria;
      applied.value = { accountId: vars.accountId, criteria: vars.criteria };
      page.value = 1;
      panelOpen.value = false;
    },
    onError() {
      toast(t('common.loadError'), 'error');
    },
    onSettled: (_data, _error, vars) => settle(vars),
  });

  const clearMutation = useMutation({
    mutationFn: async (vars: Sent) =>
      unwrap(
        await apiClient.DELETE('/operations/search', {
          params: { query: { accountId: vars.accountId } },
        }),
      ),
    async onSuccess(_data, vars) {
      if (isLatest(vars)) {
        applied.value = null;
        criteria.value = undefined;
        page.value = 1;
        panelOpen.value = false;
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.operations.all(vars.accountId) });
    },
    onError() {
      toast(t('common.loadError'), 'error');
    },
    onSettled: (_data, _error, vars) => settle(vars),
  });

  function send(next: SearchCriteria | null) {
    const vars = { accountId: accountId.value, pageSize: pageSize.value, seq: ++sent };
    pending.value = { accountId: vars.accountId, criteria: next };
    if (next) searchMutation.mutate({ ...vars, criteria: next });
    else clearMutation.mutate(vars);
  }

  return {
    page,
    setPageSize,
    list,
    isError,
    isPending,
    isActive,
    panelOpen,
    criteria,
    appliedCriteria,
    openPanel: () => {
      panelOpen.value = true;
    },
    closePanel: () => {
      panelOpen.value = false;
    },
    run: (submitted: SearchCriteria) => send(submitted),
    clear: () => send(null),
  };
}
