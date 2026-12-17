import { computed, type ComputedRef } from 'vue';
import { useChartPalette } from '../components/chartColors';
import { useAccountsQuery } from './useReferenceQueries';

/**
 * Picks a currency's chart color, decided from the member's accounts rather
 * than from one chart's series, so a currency keeps its color from page to
 * page: the main currency (the one on the most accounts, the first
 * alphabetically on a tie) takes the first series color, the other held
 * currencies the next ones in alphabetical order (shortcut: a fourth
 * currency shares the third color, until charts fold the rest). While the
 * accounts load, or with none, every currency takes the first color, so
 * nothing flashes; a currency no account holds takes the third.
 */
// The member's held currencies, main first (the one on the most accounts,
// the first alphabetically on a tie), then the others alphabetically.
function useRankedCurrencies() {
  const { accountsQuery, accounts } = useAccountsQuery();
  const ranked = computed(() => {
    const counts = new Map<string, number>();
    for (const { currency } of accounts.value) {
      counts.set(currency, (counts.get(currency) ?? 0) + 1);
    }
    const byCount = [...counts].sort(
      ([a, countA], [b, countB]) => countB - countA || a.localeCompare(b),
    );
    const main = byCount[0]?.[0];
    const others = byCount
      .map(([currency]) => currency)
      .filter((c) => c !== main)
      .sort();
    return main === undefined ? [] : [main, ...others];
  });
  return { accountsQuery, ranked };
}

export function useCurrencyColors(): (currency: string) => string {
  const { accountsQuery, ranked } = useRankedCurrencies();
  const palette = useChartPalette();
  return (currency) => {
    const [first, second, third] = palette.value.series;
    if (accountsQuery.isPending.value || ranked.value.length === 0) return first;
    const index = ranked.value.indexOf(currency);
    if (index === -1) return third;
    return [first, second, third][Math.min(index, 2)];
  };
}

/** The main currency, as useCurrencyColors ranks it; undefined while loading or with no account. */
export function useMainCurrency(): ComputedRef<string | undefined> {
  const { ranked } = useRankedCurrencies();
  return computed(() => ranked.value[0]);
}
