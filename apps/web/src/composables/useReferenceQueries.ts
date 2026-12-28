import { computed } from 'vue';
import { useQuery } from '@tanstack/vue-query';
import { apiClient } from '../api/client';
import { queryKeys } from '../api/queryKeys';
import { unwrap } from '../api/unwrap';

// The `*Query` returned alongside each list is the raw query, for the rare
// caller that needs to know whether data has actually arrived or the
// request failed (`isError`, `isLoadingError`).
function useListQuery<T>(
  queryKey: readonly string[],
  fetchList: () => Promise<{ data?: T[]; error?: unknown; response: Response }>,
  // Left out (not passed as undefined) so the client's default stale time
  // applies.
  options: { staleTime?: number } = {},
) {
  const query = useQuery({
    queryKey,
    queryFn: async () => unwrap<T[]>(await fetchList()),
    ...options,
  });
  const list = computed(() => query.data.value ?? []);
  return { query, list };
}

export function useAccountsQuery(options: { staleTime?: number } = {}) {
  const { query, list } = useListQuery(
    queryKeys.accounts,
    () => apiClient.GET('/accounts'),
    options,
  );
  return { accountsQuery: query, accounts: list };
}

export function useBanksQuery() {
  const { query, list } = useListQuery(queryKeys.banks, () => apiClient.GET('/banks'));
  return { banksQuery: query, banks: list };
}

// The member's tags, across their accounts.
export function useOperationTagsQuery() {
  const query = useQuery({
    queryKey: queryKeys.operationTags,
    queryFn: async () => unwrap(await apiClient.GET('/operations/autocomplete/tags')).tags,
  });
  return { operationTags: computed(() => query.data.value ?? []) };
}

// Seeded and not user-editable, so one fetch per session is enough.
const REFERENCE_DATA_OPTIONS = { staleTime: Infinity };

export function useCategoriesQuery() {
  const { query, list } = useListQuery(
    queryKeys.categories,
    () => apiClient.GET('/reference-data/categories'),
    REFERENCE_DATA_OPTIONS,
  );
  return { categoriesQuery: query, categories: list };
}

export function usePaymentMethodsQuery() {
  const { query, list } = useListQuery(
    queryKeys.paymentMethods,
    () => apiClient.GET('/reference-data/payment-methods'),
    REFERENCE_DATA_OPTIONS,
  );
  return { paymentMethodsQuery: query, paymentMethods: list };
}
