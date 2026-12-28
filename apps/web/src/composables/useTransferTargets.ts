import { computed } from 'vue';
import { fullyActiveAccounts } from '../domain/accounts';
import { currencySymbol } from '../domain/money';
import type { Account, Bank } from '../pages/accounts/accounts.types';

/**
 * Transfer-target choices for an operation-like form: the member's other
 * fully active accounts (open, in a known open bank: none while the banks load)
 * sharing the source account's currency, plus — when editing a row whose
 * stored transfer account has since gone inactive — that stored account
 * kept selectable so the pair can be preserved, retargeted, or unlinked.
 * `amountCurrencySymbol` rides along since it's derived from the same
 * source-account lookup.
 */
export function useTransferTargets(
  accountId: () => string,
  accounts: () => Account[],
  banks: () => Bank[],
  currentTransferAccountId: () => string | null | undefined,
) {
  const sourceCurrency = computed(() => accounts().find((a) => a.id === accountId())?.currency);
  const transferTargets = computed(() => {
    const eligible = fullyActiveAccounts(accounts(), banks()).filter(
      (a) => a.id !== accountId() && a.currency === sourceCurrency.value,
    );
    const storedTargetId = currentTransferAccountId();
    if (storedTargetId && !eligible.some((a) => a.id === storedTargetId)) {
      const stored = accounts().find((a) => a.id === storedTargetId);
      if (stored) eligible.push(stored);
    }
    return eligible;
  });
  const amountCurrencySymbol = computed(() =>
    sourceCurrency.value ? currencySymbol(sourceCurrency.value) : '',
  );

  return { sourceCurrency, transferTargets, amountCurrencySymbol };
}
