<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import AppIcon from '../../components/AppIcon.vue';
import PaymentMethodIcon from '../../components/PaymentMethodIcon.vue';
import { formatDate, formatMoney } from '../../domain/money';
import { paymentMethodName, thirdPartyLabel } from '../../domain/referenceData';
import type { Operation, PaymentMethod } from '../../domain/referenceData';

// One operation in the day-grouped list: its category's initial (the third
// party's without one), third party, "category · payment method" (and a
// transfer's other account), tags, badges in a column of their own and signed
// amount. The whole row opens the edit; its checkbox shows on hover or focus,
// and while any row is selected.
const props = defineProps<{
  operation: Operation;
  categoryName?: string;
  paymentMethods: PaymentMethod[];
  // "→ Savings" for a transfer to another account of the member's.
  transferText: string | null;
  currency: string;
  editable: boolean;
  selectable: boolean;
  selected: boolean;
}>();
const emit = defineEmits<{ edit: []; toggle: [] }>();

const { t } = useI18n();

const title = computed(() =>
  thirdPartyLabel(props.operation.thirdParty, props.operation.paymentMethodId),
);
// The first character, not code unit: an emoji stays whole.
const initial = computed(() =>
  Array.from((props.categoryName || title.value).trim())[0]?.toUpperCase(),
);
const isCredit = computed(() => props.operation.debit === null);
// A zero debit is still a debit, hence the sign from the column, not the value.
const amount = computed(
  () =>
    `${isCredit.value ? '+' : '−'}${formatMoney(
      props.operation.debit ?? props.operation.credit ?? 0,
      props.currency,
    )}`,
);
const meta = computed(() =>
  [
    props.categoryName,
    paymentMethodName(props.operation.paymentMethodId, props.paymentMethods),
  ].filter(Boolean),
);
const date = computed(() => formatDate(props.operation.valueDate));
</script>

<template>
  <li class="op-row" :class="{ 'is-selected': selected }" data-testid="operation-row">
    <span class="op-check">
      <input
        v-if="selectable"
        type="checkbox"
        :aria-label="t('common.selectRow', { name: `${title} – ${date}` })"
        :checked="selected"
        @change="emit('toggle')"
      />
    </span>
    <component
      :is="editable ? 'button' : 'div'"
      :type="editable ? 'button' : undefined"
      class="op-main"
      @click="editable && emit('edit')"
    >
      <!-- The button's name is its content: what, how, its status, how much. -->
      <span v-if="editable" class="visually-hidden">{{ t('operations.edit') }}</span>
      <span class="op-avatar" aria-hidden="true">
        <template v-if="initial">{{ initial }}</template>
        <PaymentMethodIcon v-else :id="operation.paymentMethodId" :payment-methods="[]" />
      </span>
      <span class="op-text">
        <span class="op-title">{{ title }}</span>
        <span class="op-meta">
          {{ meta.join(' · ')
          }}<template v-if="transferText">
            ·
            <span data-testid="transfer-counterpart">{{ transferText }}</span></template
          >
        </span>
        <span v-if="operation.tags.length" class="op-tags" data-testid="operation-tags">
          <span v-for="tag in operation.tags" :key="tag" class="pill pill-tag">{{ tag }}</span>
        </span>
      </span>
      <span v-if="operation.reconciled || operation.schedulerId" class="op-badges">
        <span
          v-if="operation.reconciled"
          class="op-badge is-reconciled"
          data-testid="badge-reconciled"
        >
          <AppIcon name="check" :size="14" />
          {{ t('operations.badge.reconciled') }}
        </span>
        <span v-if="operation.schedulerId" class="op-badge" data-testid="badge-scheduled">
          {{ t('operations.badge.scheduled') }}
        </span>
      </span>
      <span class="op-amount" :class="{ 'is-credit': isCredit }">{{ amount }}</span>
    </component>
  </li>
</template>

<style scoped>
.op-row {
  display: flex;
  align-items: stretch;
  border-top: 1px solid var(--border);
}
.op-row:first-child {
  border-top: none;
}
.op-row.is-selected {
  background: var(--accent-soft);
}
.op-check {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 44px;
}
/* Shown on hover or focus, while any row is selected (the list's
   .is-selecting), and always where there is no hover. */
.op-check input {
  width: 18px;
  height: 18px;
  opacity: 0;
  cursor: pointer;
}
.op-row:hover .op-check input,
.op-row:focus-within .op-check input,
:global(.is-selecting) .op-check input,
.op-check input:checked {
  opacity: 1;
}
@media (hover: none) {
  .op-check input {
    opacity: 1;
  }
}
.op-main {
  display: flex;
  flex: 1;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
  min-height: 60px;
  padding: var(--space-3) var(--space-4) var(--space-3) 0;
  color: var(--text);
  font: inherit;
  text-align: start;
  background: none;
  border: none;
}
button.op-main {
  cursor: pointer;
}
button.op-main:hover .op-title {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.op-avatar {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  color: var(--accent-strong);
  font-size: 14px;
  font-weight: 700;
  background: var(--accent-soft);
  border-radius: 11px;
}
.op-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.op-title {
  overflow: hidden;
  font-weight: 500;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.op-meta {
  overflow: hidden;
  color: var(--text-muted);
  font-size: 13px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.op-tags,
.op-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.op-tags {
  margin-top: 2px;
}
/* A column of its own between the text and the amount, so the badges line up
   from one row to the next. */
.op-badges {
  flex: none;
  flex-direction: column;
  align-items: flex-end;
  width: 7rem;
}
@media (max-width: 640px) {
  .op-badges {
    width: auto;
  }
  .op-amount {
    min-width: 0;
  }
}
.op-badge {
  padding: 1px 8px;
  color: var(--text-muted);
  font-size: 13px;
  background: var(--surface-sunk);
  border-radius: var(--radius-pill);
}
.op-badge.is-reconciled {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--success);
}
.op-amount {
  flex: none;
  min-width: 7.5rem;
  text-align: right;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.op-amount.is-credit {
  color: var(--success);
}
</style>
