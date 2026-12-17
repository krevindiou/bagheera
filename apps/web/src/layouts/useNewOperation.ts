import { computed, ref } from 'vue';
import { useAccountsQuery, useBanksQuery } from '../composables/useReferenceQueries';
import { fullyActiveAccounts } from '../domain/accounts';

// One "New operation" dialog for the whole app, opened from the top bar or
// the tab bar and rendered by BaseLayout, which reads this flag alone: it
// also renders signed out, where the account queries must not run.
export const newOperationOpen = ref(false);
const open = newOperationOpen;

// `activeAccounts`: the accounts an operation can be recorded on (neither
// the account nor its bank closed); the global action hides without one.
export function useNewOperation() {
  const { accounts } = useAccountsQuery();
  const { banks } = useBanksQuery();
  const activeAccounts = computed(() => fullyActiveAccounts(accounts.value, banks.value));
  return { open, accounts, activeAccounts, banks };
}
