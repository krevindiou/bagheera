<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import AppIcon from '../../components/AppIcon.vue';
import CategorySelect from '../../components/CategorySelect.vue';
import { today as todayIn } from '../../domain/money';
import { groupCategories } from '../../domain/referenceData';
import type { Category, PaymentMethod, SearchCriteria } from '../../domain/referenceData';
import { useSessionStore } from '../../stores/session.store';
import { PERIOD_KEYS, periodPresets, presetFor } from './periodPresets';
import {
  compactCriteria,
  isEmptyCriteria,
  searchChips,
  withoutChip,
  type ChipKey,
} from './searchChips';

// The operations page's quick filters (third party, period, category,
// reconciliation) over the same search criteria as the full search panel
// ("More filters"), and every applied criterion as a removable chip. Each
// change emits the whole merged search, or `clear` once nothing is left.
const props = defineProps<{
  // The applied search, if any.
  criteria?: SearchCriteria;
  categories: Category[];
  paymentMethods: PaymentMethod[];
  // While the account's list first loads: a change then would be merged
  // onto nothing and replace the search the server remembers for it.
  disabled?: boolean;
}>();
const emit = defineEmits<{ apply: [SearchCriteria]; clear: []; more: [] }>();

const session = useSessionStore();
const today = computed(() => todayIn(session.member?.timeZone));
const applied = computed(() => compactCriteria(props.criteria ?? {}));

function merge(patch: SearchCriteria, remove: (keyof SearchCriteria)[] = []) {
  const next: SearchCriteria = { ...applied.value, ...patch };
  for (const field of remove) delete next[field];
  if (isEmptyCriteria(next)) emit('clear');
  else emit('apply', compactCriteria(next));
}

// Third party: searched after a pause in typing, or at once on Enter.
const TEXT_DELAY_MS = 400;
const text = ref(applied.value.thirdParty ?? '');
watch(
  () => applied.value.thirdParty,
  (value) => {
    text.value = value ?? '';
  },
);
let textTimer: ReturnType<typeof setTimeout> | undefined;
function applyText() {
  clearTimeout(textTimer);
  textTimer = undefined;
  const value = text.value.trim();
  if (value === (applied.value.thirdParty ?? '')) return;
  merge(value ? { thirdParty: value } : {}, value ? [] : ['thirdParty']);
}
function onTextInput() {
  clearTimeout(textTimer);
  textTimer = setTimeout(applyText, TEXT_DELAY_MS);
}
onBeforeUnmount(() => clearTimeout(textTimer));

const period = computed({
  get: () => {
    const { dateFrom, dateTo } = applied.value;
    if (!dateFrom && !dateTo) return '';
    return presetFor(applied.value, today.value) ?? 'custom';
  },
  set: (key: string) => {
    const preset = periodPresets(today.value).find((p) => p.key === key);
    if (preset) merge({ dateFrom: preset.dateFrom, dateTo: preset.dateTo });
    else if (key === '') merge({}, ['dateFrom', 'dateTo']);
  },
});

// A search on several categories (from the full panel) shows as its chip.
const categoryGroups = computed(() => groupCategories(props.categories));
const category = computed<string | undefined>({
  get: () => (applied.value.categoryIds?.length === 1 ? applied.value.categoryIds[0] : ''),
  set: (id) => {
    if (id) merge({ categoryIds: [id] });
    else merge({}, ['categoryIds']);
  },
});

const reconciled = computed({
  get: () => (applied.value.reconciled === undefined ? '' : String(applied.value.reconciled)),
  set: (value: string) => {
    if (value === '') merge({}, ['reconciled']);
    else merge({ reconciled: value === 'true' });
  },
});

const chips = computed(() =>
  searchChips(applied.value, {
    categories: props.categories,
    paymentMethods: props.paymentMethods,
    today: today.value,
  }),
);
function removeChip(key: ChipKey) {
  const next = withoutChip(applied.value, key);
  if (isEmptyCriteria(next)) emit('clear');
  else emit('apply', next);
}
</script>

<template>
  <section class="filter-bar" :aria-label="$t('operations.filters.label')">
    <fieldset class="filter-fields" :disabled="disabled">
      <div class="filter-text">
        <AppIcon name="search" :size="16" class="filter-text-icon" />
        <input
          id="filter-text"
          v-model="text"
          type="search"
          class="form-control"
          :placeholder="$t('operations.filters.text')"
          :aria-label="$t('operations.filters.text')"
          autocomplete="off"
          @input="onTextInput"
          @keydown.enter.prevent="applyText"
        />
      </div>
      <select
        id="filter-period"
        v-model="period"
        class="form-select"
        :aria-label="$t('operations.filters.period')"
      >
        <option value="">{{ $t('operations.filters.anyPeriod') }}</option>
        <option v-for="key in PERIOD_KEYS" :key="key" :value="key">
          {{ $t(`operations.filters.periods.${key}`) }}
        </option>
        <option v-if="period === 'custom'" value="custom" disabled>
          {{ $t('operations.filters.customPeriod') }}
        </option>
      </select>
      <CategorySelect
        id="filter-category"
        v-model="category"
        class="form-select"
        :groups="categoryGroups"
        :all-categories="categories"
        :empty-label="$t('operations.filters.anyCategory')"
        :aria-label="$t('operations.filters.category')"
      />
      <select
        id="filter-reconciled"
        v-model="reconciled"
        class="form-select"
        :aria-label="$t('operations.filters.reconciled')"
      >
        <option value="">{{ $t('operations.filters.reconciledAny') }}</option>
        <option value="true">{{ $t('operations.filters.reconciledTrue') }}</option>
        <option value="false">{{ $t('operations.filters.reconciledFalse') }}</option>
      </select>
      <button
        type="button"
        class="btn btn-outline-secondary more-filters"
        data-testid="more-filters"
        @click="emit('more')"
      >
        {{ $t('operations.filters.more') }}
      </button>
    </fieldset>

    <ul v-if="chips.length > 0" class="filter-chips" :aria-label="$t('operations.filters.applied')">
      <li v-for="chip in chips" :key="chip.key">
        <button
          type="button"
          class="filter-chip"
          :aria-label="$t('operations.filters.remove', { label: chip.label })"
          data-testid="filter-chip"
          @click="removeChip(chip.key)"
        >
          {{ chip.label }}
          <AppIcon name="close" :size="12" />
        </button>
      </li>
      <li v-if="chips.length > 1">
        <button
          type="button"
          class="filters-clear"
          data-testid="filters-clear"
          @click="emit('clear')"
        >
          {{ $t('operations.filters.clearAll') }}
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.filter-bar {
  margin-bottom: var(--space-4);
}
.filter-fields {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
/* :deep: CategorySelect renders two roots (field and list), so its field
   never carries this component's scope attribute. */
.filter-fields > :deep(.form-select) {
  width: auto;
  min-width: 0;
  max-width: 220px;
}
.filter-text {
  position: relative;
  flex: 1 1 220px;
}
.filter-text .form-control {
  padding-left: 36px;
}
.filter-text-icon {
  position: absolute;
  top: 50%;
  left: 12px;
  color: var(--text-muted);
  transform: translateY(-50%);
  pointer-events: none;
}
.more-filters {
  white-space: nowrap;
}
.filter-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin: var(--space-3) 0 0;
  padding: 0;
  list-style: none;
}
.filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 0 var(--space-3);
  color: var(--accent-strong);
  font-size: 13px;
  font-weight: 500;
  background: var(--accent-soft);
  border: none;
  border-radius: var(--radius-pill);
  cursor: pointer;
}
.filters-clear {
  min-height: 32px;
  padding: 0 var(--space-2);
  color: var(--text-muted);
  font-size: 13px;
  text-decoration: underline;
  text-underline-offset: 3px;
  background: none;
  border: none;
  cursor: pointer;
}
/* On a phone the fields share rows two by two under the full-width search. */
@media (max-width: 719.98px) {
  .filter-text {
    flex-basis: 100%;
  }
  .filter-fields > :deep(.form-select),
  .more-filters {
    flex: 1 1 calc(50% - var(--space-2));
    max-width: none;
  }
}
</style>
