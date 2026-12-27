<script setup lang="ts">
import {
  FIELD_LIMITS,
  MAX_VALUE_DATE,
  MIN_VALUE_DATE,
  type EntryType,
} from '@bagheera/reference-data';
import { AMOUNT_CEILING } from '@bagheera/money';
import { computed, nextTick, ref, watch, type Ref } from 'vue';
import { useField } from 'vee-validate';
import { useI18n } from 'vue-i18n';
import CategorySelect from '../../components/CategorySelect.vue';
import EntryTypeRadio from '../../components/EntryTypeRadio.vue';
import FormField from '../../components/FormField.vue';
import MoneyInput from '../../components/MoneyInput.vue';
import { useThirdPartyAutocomplete } from '../../composables/useThirdPartyAutocomplete';
import { useTransferTargets } from '../../composables/useTransferTargets';
import { useTypedReferenceData } from '../../composables/useTypedReferenceData';
import type { Account, Bank } from '../accounts/accounts.types';
import { referenceName } from '../../i18n/referenceNames';
import AccountOptions from '../../components/AccountOptions.vue';
import { accountLabel, groupAccountsByBank } from '../../domain/accounts';
import { today, valueDateRange } from '../../domain/money';
import { useSessionStore } from '../../stores/session.store';
import {
  TRANSFER_PAYMENT_METHOD_IDS,
  type Category,
  type PaymentMethod,
} from '../../domain/referenceData';

// The fields operations and schedulers share, bound by name to the parent's
// `useForm` (by injection), in the spec's order: type, amount, third party
// and date side by side, category and payment method side by side; notes,
// reconciled and the `end` slot sit
// behind "Add a note, tags". `idPrefix` builds the input ids; slots
// `after-value-date`, `after-payment-method` (kept in view) and `end` (behind
// the disclosure) add form-specific fields.
const props = defineProps<{
  idPrefix: string;
  accountId: string;
  categories: Category[];
  paymentMethods: PaymentMethod[];
  accounts: Account[];
  banks: Bank[];
  // The row's stored transfer account when editing, kept selectable even
  // if it has since gone inactive.
  storedTransferAccountId?: string | null;
  valueDateLabel: string;
  // Scheduler-only: text to show under the value date field (e.g. a
  // past-occurrences warning); the caller decides when it applies.
  valueDateHint?: string;
  // Scheduler-only: a first occurrence is planned ahead, so no "Yesterday".
  hideYesterday?: boolean;
}>();

const { locale } = useI18n();

const { value: type } = useField<EntryType>('type');
const { value: thirdParty, errorMessage: thirdPartyError } = useField<string | undefined>(
  'thirdParty',
);
const { value: amount, errorMessage: amountError } = useField<number | string | undefined>(
  'amount',
);
const { value: categoryId, setValue: setCategoryId } = useField<string | undefined>('categoryId');
const {
  value: paymentMethodId,
  errorMessage: paymentMethodError,
  setValue: setPaymentMethodId,
} = useField<string | undefined>('paymentMethodId');
const { value: transferAccountId, setValue: setTransferAccountId } = useField<string | undefined>(
  'transferAccountId',
);
// An unset id is undefined in the form (the schema parses '' into it, even
// in initial values), which matches no option and leaves a select blank:
// bind it as '' so the empty-valued placeholder option shows instead.
function selectModel(field: Ref<string | undefined>) {
  return computed({
    get: () => field.value ?? '',
    set: (value: string) => {
      field.value = value;
    },
  });
}
const categoryModel = selectModel(categoryId);
const paymentMethodModel = selectModel(paymentMethodId);
const transferAccountModel = selectModel(transferAccountId);
const { value: valueDate, errorMessage: valueDateError } = useField<string>('valueDate');
const { value: notes } = useField<string | undefined>('notes');
const { value: reconciled } = useField<boolean | undefined>('reconciled');

const { groupedCategories, filteredPaymentMethods } = useTypedReferenceData(
  type,
  () => props.categories,
  () => props.paymentMethods,
  { categoryId, setCategoryId, paymentMethodId, setPaymentMethodId },
);
const { sourceCurrency, transferTargets, amountCurrencySymbol } = useTransferTargets(
  () => props.accountId,
  () => props.accounts,
  () => props.banks,
  () => props.storedTransferAccountId,
);
// A change of account (the global dialog's select) can rule the chosen
// target out — itself, or another currency: drop it rather than submit a
// value the select no longer shows.
watch(transferTargets, (targets) => {
  const id = transferAccountId.value;
  if (id !== undefined && !targets.some((a) => a.id === id)) {
    setTransferAccountId(undefined, false);
  }
});
const transferGroups = computed(() =>
  groupAccountsByBank(transferTargets.value, props.banks).map(({ bank, accounts }) => ({
    label: bank,
    options: accounts.map((a) => ({ value: a.id, label: accountLabel(a, props.banks) })),
  })),
);
const showTransferAccount = computed(
  () =>
    paymentMethodId.value !== undefined &&
    TRANSFER_PAYMENT_METHOD_IDS.includes(paymentMethodId.value),
);

// Different copy for an amount over AMOUNT_CEILING and for the rest
// (zero, negative, or too small to store).
const amountErrorKey = computed(() => {
  const value = Number(amount.value);
  if (value > AMOUNT_CEILING) return 'operations.validation.amountTooHigh';
  return 'operations.validation.amount';
});

const amountInput = ref<InstanceType<typeof MoneyInput> | null>(null);
const valueDateInput = ref<HTMLInputElement | null>(null);
// For "Save & add another", which starts the next entry here.
defineExpose({ focus: () => amountInput.value?.focus() });

// "Today" / "Yesterday", in the member's time zone.
const session = useSessionStore();
function setValueDate(daysAgo: number) {
  const date = new Date(`${today(session.member?.timeZone)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - daysAgo);
  valueDate.value = date.toISOString().slice(0, 10);
}

// Open from the start when one of the fields behind it is already set.
const moreOpen = ref(!!notes.value || !!reconciled.value);
// Only the category the autocomplete itself filled is replaced by a later match:
// one the member picked, or that came with the entry being edited, is theirs.
let autofilledCategoryId: string | undefined;
const { suggestions } = useThirdPartyAutocomplete(thirdParty, type, (matchedCategoryId) => {
  if (!categoryId.value || categoryId.value === autofilledCategoryId) {
    categoryId.value = matchedCategoryId;
    autofilledCategoryId = matchedCategoryId;
  }
});

// "change" fires on picking a datalist suggestion (unlike "input"): move
// on to the date.
function onThirdPartyChange() {
  const isSuggestion = suggestions.value.some((s) => s.thirdParty === thirdParty.value);
  if (isSuggestion) {
    void nextTick(() => valueDateInput.value?.focus());
  }
}
</script>

<template>
  <EntryTypeRadio v-model="type" :id-prefix="`${idPrefix}-type`" block />

  <FormField
    class="amount-field"
    :label="$t('operations.amount')"
    :for="`${idPrefix}-amount`"
    label-hidden
    :error="amountError && $t(amountErrorKey)"
  >
    <MoneyInput
      :id="`${idPrefix}-amount`"
      ref="amountInput"
      v-model="amount"
      :symbol="amountCurrencySymbol"
      :invalid="!!amountError"
      large
    />
  </FormField>

  <div class="field-pair">
    <FormField
      class="position-relative"
      :label="$t('operations.thirdParty')"
      :for="`${idPrefix}-third-party`"
      :error="
        thirdPartyError === 'tooLong'
          ? $t('auth.validation.maxLength', { max: FIELD_LIMITS.THIRD_PARTY })
          : thirdPartyError && $t('auth.validation.required')
      "
    >
      <input
        :id="`${idPrefix}-third-party`"
        ref="thirdPartyInput"
        v-model="thirdParty"
        type="text"
        :list="`${idPrefix}-third-party-suggestions`"
        :maxlength="FIELD_LIMITS.THIRD_PARTY"
        autocomplete="off"
        class="form-control"
        :class="{ 'is-invalid': thirdPartyError }"
        @change="onThirdPartyChange"
      />
      <datalist :id="`${idPrefix}-third-party-suggestions`">
        <option v-for="s in suggestions" :key="s.thirdParty" :value="s.thirdParty" />
      </datalist>
    </FormField>

    <FormField
      :label="valueDateLabel"
      :for="`${idPrefix}-value-date`"
      :error="valueDateError && $t('operations.validation.valueDate', valueDateRange())"
      :hint="valueDateHint"
    >
      <input
        :id="`${idPrefix}-value-date`"
        ref="valueDateInput"
        v-model="valueDate"
        type="date"
        :min="MIN_VALUE_DATE"
        :max="MAX_VALUE_DATE"
        :lang="locale"
        class="form-control"
        :class="{ 'is-invalid': valueDateError }"
      />
      <div class="date-shortcuts">
        <button type="button" class="date-shortcut" @click="setValueDate(0)">
          {{ $t('operations.today') }}
        </button>
        <button v-if="!hideYesterday" type="button" class="date-shortcut" @click="setValueDate(1)">
          {{ $t('operations.yesterday') }}
        </button>
      </div>
    </FormField>
  </div>

  <slot name="after-value-date" />

  <div class="field-pair">
    <FormField :label="$t('operations.category')" :for="`${idPrefix}-category`">
      <CategorySelect
        :id="`${idPrefix}-category`"
        v-model="categoryModel"
        :groups="groupedCategories"
        :all-categories="categories"
        :empty-label="$t('operations.noCategory')"
      />
    </FormField>

    <FormField
      :label="$t('operations.paymentMethod')"
      :for="`${idPrefix}-payment-method`"
      :error="paymentMethodError && $t('auth.validation.required')"
    >
      <select
        :id="`${idPrefix}-payment-method`"
        v-model="paymentMethodModel"
        class="form-select"
        :class="{ 'is-invalid': paymentMethodError }"
      >
        <option value="">{{ $t('operations.choosePaymentMethod') }}</option>
        <option v-for="pm in filteredPaymentMethods" :key="pm.id" :value="pm.id">
          {{ referenceName('paymentMethods', pm.name) }}
        </option>
      </select>
    </FormField>
  </div>

  <FormField
    v-if="showTransferAccount"
    class="transfer-accent"
    :label="$t(type === 'credit' ? 'operations.transferFromAccount' : 'operations.transferAccount')"
    :for="`${idPrefix}-transfer-account`"
    :hint="sourceCurrency && $t('operations.transferCurrencyHint', { currency: sourceCurrency })"
  >
    <select :id="`${idPrefix}-transfer-account`" v-model="transferAccountModel" class="form-select">
      <option value="">{{ $t('operations.externalAccount') }}</option>
      <AccountOptions :groups="transferGroups" />
    </select>
  </FormField>

  <slot name="after-payment-method" />

  <button
    v-if="!moreOpen"
    type="button"
    class="more-fields"
    :aria-expanded="moreOpen"
    data-testid="more-fields"
    @click="moreOpen = true"
  >
    + {{ $t('operations.moreFields') }}
  </button>
  <div v-show="moreOpen">
    <FormField :label="$t('operations.notes')" :for="`${idPrefix}-notes`">
      <textarea :id="`${idPrefix}-notes`" v-model="notes" class="form-control"></textarea>
    </FormField>

    <div class="mb-3 form-check">
      <input
        :id="`${idPrefix}-reconciled`"
        v-model="reconciled"
        type="checkbox"
        class="form-check-input"
      />
      <label class="form-check-label" :for="`${idPrefix}-reconciled`">{{
        $t('operations.reconciled')
      }}</label>
    </div>

    <slot name="end" />
  </div>
</template>

<style scoped>
/* Two fields to a row; one per row on a phone. */
.field-pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: var(--space-3);
  align-items: start;
}
@media (max-width: 520px) {
  .field-pair {
    grid-template-columns: minmax(0, 1fr);
  }
}
.date-shortcuts {
  display: flex;
  gap: var(--space-2);
  margin-top: var(--space-2);
}
.date-shortcut,
.more-fields {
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
.more-fields {
  margin-bottom: var(--space-3);
  background: none;
  padding: 0;
}
.transfer-accent {
  border-left: 2px solid var(--border-strong);
  padding-left: 12px;
}
</style>
