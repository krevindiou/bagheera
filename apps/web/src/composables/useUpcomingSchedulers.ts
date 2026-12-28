import { computed } from 'vue';
import { useQueries } from '@tanstack/vue-query';
import { apiClient } from '../api/client';
import { queryKeys } from '../api/queryKeys';
import { unwrap } from '../api/unwrap';
import { fullyActiveAccounts } from '../domain/accounts';
import { today } from '../domain/money';
import type { Account } from '../pages/accounts/accounts.types';
import type { Scheduler } from '../pages/schedulers/schedulers.types';
import { useSessionStore } from '../stores/session.store';
import { useAccountsQuery, useBanksQuery } from './useReferenceQueries';

export interface UpcomingItem {
  scheduler: Scheduler;
  account: Account;
  transferAccount: Account | null;
  currency: string;
  // A transfer whose other account is no longer in use: the sweep skips it,
  // so its next date never moves.
  held: boolean;
}

export interface UpcomingGroup {
  key: 'week' | 'month' | 'later' | 'stopped';
  items: UpcomingItem[];
}

// The API's largest page: an account's schedulers are read in as few calls
// as it allows.
const PAGE = 100;

async function everySchedulerOf(accountId: string): Promise<Scheduler[]> {
  const all: Scheduler[] = [];
  for (let page = 1; ; page++) {
    const list = unwrap(
      await apiClient.GET('/schedulers', {
        params: { query: { accountId, page, pageSize: PAGE } },
      }),
    );
    all.push(...list.items);
    if (list.items.length === 0 || all.length >= list.total) return all;
  }
}

// ISO dates compare as strings; these are calendar days, so UTC is safe.
function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function endOfWeek(isoDate: string): string {
  // Weeks end on Sunday (getUTCDay 0).
  const day = new Date(`${isoDate}T00:00:00Z`).getUTCDay();
  return addDays(isoDate, (7 - day) % 7);
}

function endOfMonth(isoDate: string): string {
  const [year, month] = isoDate.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

/**
 * The schedulers of every account still in use (neither it nor its bank
 * closed), merged and sorted by next date. One query per account: the API
 * lists schedulers per account only.
 */
export function useUpcomingSchedulers() {
  const session = useSessionStore();
  const { accounts, accountsQuery } = useAccountsQuery();
  const { banks, banksQuery } = useBanksQuery();
  const active = computed(() => fullyActiveAccounts(accounts.value, banks.value));

  const queries = useQueries({
    queries: computed(() =>
      active.value.map((account) => ({
        queryKey: [...queryKeys.schedulers.all(account.id), 'every'] as const,
        queryFn: () => everySchedulerOf(account.id),
        // The sweep advances next dates hourly and every client change
        // invalidates this key; a short cache keeps Home and Upcoming from
        // spending the member's scheduler reads on each visit.
        staleTime: 5 * 60 * 1000,
      })),
    ),
  });

  const items = computed<UpcomingItem[]>(() => {
    const byId = new Map(accounts.value.map((a) => [a.id, a]));
    const inUse = new Set(active.value.map((a) => a.id));
    return active.value.flatMap((account, index) =>
      (queries.value[index]?.data ?? []).map((scheduler) => ({
        scheduler,
        account,
        transferAccount: scheduler.transferAccountId
          ? (byId.get(scheduler.transferAccountId) ?? null)
          : null,
        currency: account.currency,
        held: scheduler.transferAccountId !== null && !inUse.has(scheduler.transferAccountId),
      })),
    );
  });

  const upcoming = computed(() =>
    items.value
      .filter((item) => item.scheduler.nextOccurrence !== null && !item.held)
      .sort(
        (a, b) =>
          a.scheduler.nextOccurrence!.localeCompare(b.scheduler.nextOccurrence!) ||
          a.scheduler.thirdParty.localeCompare(b.scheduler.thirdParty),
      ),
  );

  const groups = computed<UpcomingGroup[]>(() => {
    const now = today(session.member?.timeZone);
    const weekEnd = endOfWeek(now);
    const monthEnd = endOfMonth(now);
    const keyOf = (next: string): UpcomingGroup['key'] =>
      next <= weekEnd ? 'week' : next <= monthEnd ? 'month' : 'later';
    const stopped = items.value
      .filter((item) => item.scheduler.nextOccurrence === null || item.held)
      .sort((a, b) => a.scheduler.thirdParty.localeCompare(b.scheduler.thirdParty));
    const all: UpcomingGroup[] = [
      ...(['week', 'month', 'later'] as const).map((key) => ({
        key,
        items: upcoming.value.filter((item) => keyOf(item.scheduler.nextOccurrence!) === key),
      })),
      { key: 'stopped', items: stopped },
    ];
    return all.filter((group) => group.items.length > 0);
  });

  const isPending = computed(
    () =>
      accountsQuery.isPending.value ||
      banksQuery.isPending.value ||
      queries.value.some((query) => query.isPending),
  );
  const isError = computed(
    () =>
      accountsQuery.isLoadingError.value ||
      banksQuery.isLoadingError.value ||
      queries.value.some((query) => query.isLoadingError),
  );

  return { groups, upcoming, isPending, isError };
}
