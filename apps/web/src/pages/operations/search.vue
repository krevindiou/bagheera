<script setup lang="ts">
import {
  ENTRY_TYPES,
  FIELD_LIMITS,
  MAX_VALUE_DATE,
  MIN_VALUE_DATE,
  type EntryType,
} from '@bagheera/reference-data';
import { AMOUNT_CEILING } from '@bagheera/money';
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import EntryTypeRadio from '../../components/EntryTypeRadio.vue';
import FormField from '../../components/FormField.vue';
import CategorySelect from '../../components/CategorySelect.vue';
import CheckboxList from '../../components/CheckboxList.vue';
import MoneyInput from '../../components/MoneyInput.vue';
import AppDialog from '../../components/AppDialog.vue';
import { useThirdPartyAutocomplete } from '../../composables/useThirdPartyAutocomplete';
import { useTypedReferenceData } from '../../composables/useTypedReferenceData';
import { currencySymbol } from '../../domain/money';
import { paymentMethodName } from '../../domain/referenceData';
import type {
  AmountComparatorOperator,
  Category,
  PaymentMethod,
  SearchCriteria,
} from '../../domain/referenceData';

const props = withDefaults(
  defineProps<{
    categories: Category[];
    paymentMethods: PaymentMethod[];
    // The account's, shown beside the amounts.
    currency: string;
    // The member's known tags, offered as a filter when there are any.
    tags?: string[];
    initialCriteria?: SearchCriteria;
  }>(),
  { tags: () => [], initialCriteria: undefined },
);
const emit = defineEmits<{ submit: [SearchCriteria]; clear: []; cancel: [] }>();

const { locale, t } = useI18n();

// Default "Any" (no type filter) — matches both debit and credit.
const type = ref<EntryType | undefined>(undefined);
const thirdParty = ref('');
const categoryIds = ref<string[]>([]);
const paymentMethodIds = ref<string[]>([]);
const amountOperator1 = ref<'' | AmountComparatorOperator>('');
// MoneyInput's model: the raw text while it doesn't read as an amount.
const amountValue1 = ref<number | string | undefined>(undefined);
const amountOperator2 = ref<'' | AmountComparatorOperator>('');
const amountValue2 = ref<number | string | undefined>(undefined);
const dateFrom = ref('');
const dateTo = ref('');
const notes = ref('');
// Three-state, default "Reconciled & not reconciled" (no filter).
const reconciled = ref<'' | 'true' | 'false'>('');
const selectedTags = ref<string[]>([]);

// Fills the fields from the remembered search, so the panel shows what's
// applied.
function hydrate(criteria: SearchCriteria | undefined) {
  if (!criteria) return;
  type.value = criteria.type;
  thirdParty.value = criteria.thirdParty ?? '';
  categoryIds.value = criteria.categoryIds ?? [];
  paymentMethodIds.value = criteria.paymentMethodIds ?? [];
  amountOperator1.value = criteria.amountComparators?.[0]?.operator ?? '';
  amountValue1.value = criteria.amountComparators?.[0]?.value;
  amountOperator2.value = criteria.amountComparators?.[1]?.operator ?? '';
  amountValue2.value = criteria.amountComparators?.[1]?.value;
  dateFrom.value = criteria.dateFrom ?? '';
  dateTo.value = criteria.dateTo ?? '';
  notes.value = criteria.notes ?? '';
  reconciled.value =
    criteria.reconciled === undefined ? '' : criteria.reconciled ? 'true' : 'false';
  selectedTags.value = criteria.tags ?? [];
}

watch(() => props.initialCriteria, hydrate, { immediate: true });
// Registered after the first hydrate, so a remembered third party isn't
// looked up before the Member types anything.
const { suggestions } = useThirdPartyAutocomplete(thirdParty);

// A remembered tag no operation bears any more stays listed, so it can be
// unticked. Merged case-insensitively, as the API compares tags, with the
// remembered spelling winning so its box shows ticked. From the remembered
// criteria, not the live selection, so unticking a box never removes it.
const tagItems = computed(() =>
  [
    ...new Map(
      [...props.tags, ...(props.initialCriteria?.tags ?? [])].map((tag) => [
        tag.toLowerCase(),
        tag,
      ]),
    ).values(),
  ].map((tag) => ({ id: tag, label: tag })),
);

const AMOUNT_OPERATORS: AmountComparatorOperator[] = ['gt', 'gte', 'lt', 'lte', 'eq'];

const { filteredCategories, groupedCategories, filteredPaymentMethods } = useTypedReferenceData(
  type,
  () => props.categories,
  () => props.paymentMethods,
);
// With no type picked, debit and credit methods share names ("Check",
// "Transfer"), so each sits under its type's heading.
const paymentMethodItems = computed(() => {
  const items = filteredPaymentMethods.value.map((pm) => ({
    id: pm.id,
    label: paymentMethodName(pm.id, props.paymentMethods),
    type: pm.type,
  }));
  if (type.value !== undefined) return items.map(({ id, label }) => ({ id, label }));
  return ENTRY_TYPES.flatMap((entryType) =>
    items
      .filter((item) => item.type === entryType)
      .map(({ id, label }) => ({
        id,
        label,
        group: t(entryType === 'debit' ? 'operations.expense' : 'operations.income'),
      })),
  );
});

function isAmount(value: number | string | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

// buildCriteria would silently drop an unreadable amount. No lower bound: the
// API takes a zero or negative threshold.
function amountErrorKey(value: number | string | undefined): string | undefined {
  if (value === undefined || value === '') return undefined;
  if (typeof value === 'number' && value > AMOUNT_CEILING) {
    return 'operations.validation.amountTooHigh';
  }
  return isAmount(value) ? undefined : 'operations.import.reasons.amount_invalid';
}
const amountError1 = computed(() => amountErrorKey(amountValue1.value));
const amountError2 = computed(() => amountErrorKey(amountValue2.value));

// Mirrors the report form's superRefine/API's IsOnOrAfter — an inverted
// range would otherwise silently match nothing.
const dateRangeInvalid = computed(
  () => !!dateFrom.value && !!dateTo.value && dateTo.value < dateFrom.value,
);

// buildCriteria drops an amount with no operator, so a typed one defaults
// to "=" rather than vanish; a chosen operator is left alone.
watch(amountValue1, (value) => {
  if (amountOperator1.value === '' && isAmount(value)) amountOperator1.value = 'eq';
});
watch(amountValue2, (value) => {
  if (amountOperator2.value === '' && isAmount(value)) amountOperator2.value = 'eq';
});

function buildCriteria(): SearchCriteria {
  const amountComparators: SearchCriteria['amountComparators'] = [];
  // The second row is ignored unless the first has a value.
  if (amountOperator1.value && isAmount(amountValue1.value)) {
    amountComparators.push({ operator: amountOperator1.value, value: amountValue1.value });
    if (amountOperator2.value && isAmount(amountValue2.value)) {
      amountComparators.push({ operator: amountOperator2.value, value: amountValue2.value });
    }
  }
  return {
    type: type.value,
    thirdParty: thirdParty.value.trim() || undefined,
    categoryIds: categoryIds.value.length ? categoryIds.value : undefined,
    paymentMethodIds: paymentMethodIds.value.length ? paymentMethodIds.value : undefined,
    amountComparators: amountComparators.length ? amountComparators : undefined,
    dateFrom: dateFrom.value || undefined,
    dateTo: dateTo.value || undefined,
    notes: notes.value.trim() || undefined,
    reconciled: reconciled.value === '' ? undefined : reconciled.value === 'true',
    tags: selectedTags.value.length ? selectedTags.value : undefined,
  };
}

watch(type, () => {
  categoryIds.value = categoryIds.value.filter((id) =>
    filteredCategories.value.some((c) => c.id === id),
  );
  paymentMethodIds.value = paymentMethodIds.value.filter((id) =>
    filteredPaymentMethods.value.some((pm) => pm.id === id),
  );
});

function onSubmit() {
  if (dateRangeInvalid.value || amountError1.value || amountError2.value) return;
  emit('submit', buildCriteria());
}

function reset() {
  type.value = undefined;
  thirdParty.value = '';
  categoryIds.value = [];
  paymentMethodIds.value = [];
  amountOperator1.value = '';
  amountValue1.value = undefined;
  amountOperator2.value = '';
  amountValue2.value = undefined;
  dateFrom.value = '';
  dateTo.value = '';
  notes.value = '';
  reconciled.value = '';
  selectedTags.value = [];
}

function onClear() {
  reset();
  emit('clear');
}
</script>

<template>
  <AppDialog
    :title="$t('operations.search.title')"
    data-testid="search-form"
    @submit="onSubmit"
    @close="emit('cancel')"
  >
    <EntryTypeRadio
      v-model="type"
      id-prefix="search-type"
      :legend="$t('operations.search.type')"
      :any-label="$t('operations.search.anyType')"
    />

    <FormField :label="$t('operations.thirdParty')" for="search-third-party">
      <input
        id="search-third-party"
        v-model="thirdParty"
        type="text"
        list="search-third-party-suggestions"
        :maxlength="FIELD_LIMITS.THIRD_PARTY"
        autocomplete="off"
        class="form-control"
      />
      <datalist id="search-third-party-suggestions">
        <option v-for="s in suggestions" :key="s.thirdParty" :value="s.thirdParty" />
      </datalist>
    </FormField>

    <FormField
      :label="$t('operations.category')"
      for="search-categories"
      :hint="$t('operations.search.categoriesHint')"
    >
      <CategorySelect
        id="search-categories"
        v-model="categoryIds"
        multiple
        :groups="groupedCategories"
        :all-categories="props.categories"
      />
    </FormField>

    <FormField :label="$t('operations.paymentMethod')" for="search-payment-methods">
      <CheckboxList
        id="search-payment-methods"
        v-model="paymentMethodIds"
        :items="paymentMethodItems"
      />
    </FormField>

    <div class="row mb-3 align-items-end">
      <div class="col">
        <label class="form-label" for="search-amount-operator-1">{{
          $t('operations.search.amount')
        }}</label>
        <select id="search-amount-operator-1" v-model="amountOperator1" class="form-select">
          <option value="">{{ $t('operations.search.any') }}</option>
          <option v-for="op in AMOUNT_OPERATORS" :key="op" :value="op">
            {{ $t(`operations.search.operators.${op}`) }}
          </option>
        </select>
      </div>
      <div class="col">
        <MoneyInput
          v-model="amountValue1"
          :symbol="currencySymbol(currency)"
          :invalid="!!amountError1"
          :aria-label="$t('operations.search.amountValue')"
          :aria-invalid="amountError1 ? 'true' : undefined"
          :aria-describedby="amountError1 ? 'search-amount-1-error' : undefined"
        />
      </div>
      <div v-if="amountError1" id="search-amount-1-error" class="invalid-feedback d-block">
        {{ $t(amountError1) }}
      </div>
    </div>

    <div class="row mb-3 align-items-end">
      <div class="col">
        <label class="form-label" for="search-amount-operator-2">{{
          $t('operations.search.amountCondition2')
        }}</label>
        <select id="search-amount-operator-2" v-model="amountOperator2" class="form-select">
          <option value="">{{ $t('operations.search.any') }}</option>
          <option v-for="op in AMOUNT_OPERATORS" :key="op" :value="op">
            {{ $t(`operations.search.operators.${op}`) }}
          </option>
        </select>
      </div>
      <div class="col">
        <MoneyInput
          v-model="amountValue2"
          :symbol="currencySymbol(currency)"
          :invalid="!!amountError2"
          :aria-label="$t('operations.search.amountValue2')"
          :aria-invalid="amountError2 ? 'true' : undefined"
          :aria-describedby="amountError2 ? 'search-amount-2-error' : undefined"
        />
      </div>
      <div v-if="amountError2" id="search-amount-2-error" class="invalid-feedback d-block">
        {{ $t(amountError2) }}
      </div>
    </div>

    <div class="row">
      <FormField class="col" :label="$t('operations.search.dateFrom')" for="search-date-from">
        <input
          id="search-date-from"
          v-model="dateFrom"
          type="date"
          :min="MIN_VALUE_DATE"
          :max="MAX_VALUE_DATE"
          :lang="locale"
          class="form-control"
        />
      </FormField>
      <FormField
        class="col"
        :label="$t('operations.search.dateTo')"
        for="search-date-to"
        :error="dateRangeInvalid ? $t('common.dateRangeInvalid') : undefined"
      >
        <input
          id="search-date-to"
          v-model="dateTo"
          type="date"
          :min="MIN_VALUE_DATE"
          :max="MAX_VALUE_DATE"
          :lang="locale"
          class="form-control"
          :class="{ 'is-invalid': dateRangeInvalid }"
        />
      </FormField>
    </div>

    <FormField :label="$t('operations.notes')" for="search-notes">
      <input
        id="search-notes"
        v-model="notes"
        type="text"
        :maxlength="FIELD_LIMITS.SEARCH_NOTES"
        class="form-control"
      />
    </FormField>

    <FormField :label="$t('operations.reconciled')" for="search-reconciled">
      <select id="search-reconciled" v-model="reconciled" class="form-select">
        <option value="">{{ $t('operations.search.both') }}</option>
        <option value="true">{{ $t('operations.search.yes') }}</option>
        <option value="false">{{ $t('operations.search.no') }}</option>
      </select>
    </FormField>

    <FormField v-if="tagItems.length" :label="$t('operations.tags')" for="search-tags">
      <CheckboxList id="search-tags" v-model="selectedTags" :items="tagItems" />
    </FormField>

    <template #actions>
      <button type="submit" class="btn btn-primary">{{ $t('operations.search.submit') }}</button>
      <button
        type="button"
        class="btn btn-outline-secondary"
        data-testid="search-clear"
        @click="onClear"
      >
        {{ $t('operations.search.clear') }}
      </button>
    </template>
  </AppDialog>
</template>
