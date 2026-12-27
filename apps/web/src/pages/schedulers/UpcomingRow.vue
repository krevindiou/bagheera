<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { UpcomingItem } from '../../composables/useUpcomingSchedulers';
import { formatEntryAmount, today } from '../../domain/money';
import { useSessionStore } from '../../stores/session.store';
import SchedulerFrequency from './SchedulerFrequency.vue';

// One scheduled operation: when, who, from which account, how often, how
// much. The page and the home strip wrap it in their own button or link.
const props = defineProps<{ item: UpcomingItem }>();
const { t, locale } = useI18n();
const session = useSessionStore();

const scheduler = computed(() => props.item.scheduler);
const isCredit = computed(() => scheduler.value.debit === null);

const when = computed(() => {
  const next = scheduler.value.nextOccurrence;
  if (props.item.held) return t('upcoming.onHold');
  if (!next) return scheduler.value.active ? t('schedulers.ended') : t('schedulers.paused');
  return new Intl.DateTimeFormat(locale.value, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    // A date of another year says which.
    year: next.slice(0, 4) === today(session.member?.timeZone).slice(0, 4) ? undefined : 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${next}T00:00:00Z`));
});

// Money leaves the account on a debit, comes to it on a credit.
const where = computed(() => {
  const { account, transferAccount } = props.item;
  if (!transferAccount) return account.name;
  const [from, to] = isCredit.value ? [transferAccount, account] : [account, transferAccount];
  return t('upcoming.transfer', { from: from.name, to: to.name });
});

const amount = computed(() =>
  formatEntryAmount(
    isCredit.value ? 'credit' : 'debit',
    scheduler.value.debit ?? scheduler.value.credit ?? 0,
    props.item.currency,
  ),
);
</script>

<template>
  <span class="upcoming-line">
    <span class="upcoming-when">{{ when }}</span>
    <span class="upcoming-what">
      <span class="upcoming-third-party">{{ scheduler.thirdParty }}</span>
      <span class="upcoming-meta">
        {{ where }} ·
        <SchedulerFrequency :scheduler="{ ...scheduler, limitDate: null }" />
      </span>
    </span>
    <span class="upcoming-amount" :class="{ 'is-credit': isCredit }">{{ amount }}</span>
  </span>
</template>

<style scoped>
.upcoming-line {
  display: grid;
  grid-template-columns: 7rem minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
}
.upcoming-when {
  color: var(--text-muted);
  font-size: 14px;
}
.upcoming-what {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.upcoming-third-party {
  color: var(--text);
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.upcoming-meta {
  color: var(--text-muted);
  font-size: 14px;
}
.upcoming-amount {
  color: var(--text);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.upcoming-amount.is-credit {
  color: var(--success);
}
@media (max-width: 479.98px) {
  .upcoming-line {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .upcoming-when {
    grid-column: 1 / -1;
  }
}
</style>
