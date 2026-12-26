<script setup lang="ts">
import { FIELD_LIMITS } from '@bagheera/reference-data';
import { computed } from 'vue';
import { useForm } from 'vee-validate';
import { toTypedSchema } from '../../composables/toTypedSchema';
import { useI18n } from 'vue-i18n';
import { apiClient } from '../../api/client';
import { errorMessage } from '../../api/errorMessage';
import type { components } from '../../api/schema';
import FormField from '../../components/FormField.vue';
import MoneyInput from '../../components/MoneyInput.vue';
import AppDialog from '../../components/AppDialog.vue';
import { focusFirstInvalid } from '../../composables/focusFirstInvalid';
import { useToast } from '../../composables/useToast';
import { getCurrencyOptions, getGuessedCurrency } from '../../composables/useCurrencyOptions';
import { currencySymbol } from '../../domain/money';
import { useSessionStore } from '../../stores/session.store';
import { createAccountSchema, editAccountSchema, type CreateAccountForm } from './accounts.schemas';
import type { Account, Bank } from './accounts.types';

// The API narrows currency to an ISO 4217 enum; the form only validates a
// 3-letter code (see accounts.schemas.ts), so the value is cast at the API
// boundary rather than widening the form's own type.
type CurrencyCode = components['schemas']['CreateAccountDto']['currency'];

// Account creation, preselecting the bank chosen in the previous step.
// Edit mode shows bank and currency read-only, without an initial balance.
const props = defineProps<{
  banks: Bank[];
  bankId?: string;
  mode?: 'create' | 'edit';
  account?: Account;
}>();
const emit = defineEmits<{ created: [accountId: string]; updated: []; cancel: [] }>();

const { push: toast } = useToast();
const { t } = useI18n();
const currencyOptions = getCurrencyOptions();

const isEdit = computed(() => props.mode === 'edit');
const schema = computed(() => (isEdit.value ? editAccountSchema : createAccountSchema));
const selectedBankName = computed(
  () => props.banks.find((bank) => bank.id === props.account?.bankId)?.name ?? '',
);
const selectedCurrencyLabel = computed(() => {
  const code = props.account?.currency;
  const option = currencyOptions.find((o) => o.code === code);
  return option ? `${option.code} — ${option.name}` : (code ?? '');
});

const { defineField, handleSubmit, errors, isSubmitting, meta } = useForm<CreateAccountForm>({
  validationSchema: toTypedSchema(schema.value),
  initialValues: {
    bankId: props.account?.bankId ?? props.bankId ?? '',
    name: props.account?.name ?? '',
    currency:
      props.account?.currency ??
      getGuessedCurrency(currencyOptions, useSessionStore().member?.country),
  },
});
const [selectedBankId, bankIdAttrs] = defineField('bankId');
const [name, nameAttrs] = defineField('name');
const [currency, currencyAttrs] = defineField('currency');
const [initialBalance, initialBalanceAttrs] = defineField('initialBalance');
const initialBalanceCurrencySymbol = computed(() =>
  currency.value ? currencySymbol(currency.value) : '',
);

const onSubmit = handleSubmit(async (values) => {
  if (isEdit.value && props.account) {
    const { error, response } = await apiClient.PATCH('/accounts/{id}', {
      params: { path: { id: props.account.id } },
      body: {
        name: values.name,
        bankId: props.account.bankId,
        currency: props.account.currency,
      },
    });
    if (!response.ok) {
      toast(errorMessage(error) ?? t('accounts.genericError'), 'error');
      return;
    }
    toast(t('accounts.accountSaved'), 'success');
    emit('updated');
    return;
  }

  const { data, error, response } = await apiClient.POST('/accounts', {
    body: {
      bankId: values.bankId,
      name: values.name,
      currency: values.currency.toUpperCase() as CurrencyCode,
      initialBalance: values.initialBalance,
    },
  });
  if (!response.ok) {
    toast(errorMessage(error) ?? t('accounts.genericError'), 'error');
    return;
  }

  toast(t('accounts.accountSaved'), 'success');
  emit('created', data!.account.id);
}, focusFirstInvalid);
</script>

<template>
  <AppDialog
    :dirty="meta.dirty"
    :title="isEdit ? $t('accounts.editTitle') : $t('accounts.addAccount')"
    novalidate
    @submit="onSubmit"
    @close="emit('cancel')"
  >
    <FormField :label="$t('accounts.bank')" for="account-bank">
      <p v-if="isEdit" id="account-bank" class="form-control-plaintext">
        {{ selectedBankName }}
      </p>
      <select
        v-else
        id="account-bank"
        v-model="selectedBankId"
        v-bind="bankIdAttrs"
        v-autofocus
        class="form-select"
        :class="{ 'is-invalid': errors.bankId }"
      >
        <option v-for="bank in props.banks" :key="bank.id" :value="bank.id">
          {{ bank.name }}
        </option>
      </select>
    </FormField>

    <FormField
      :label="$t('accounts.accountName')"
      for="account-name"
      :error="
        errors.name === 'tooLong'
          ? $t('auth.validation.maxLength', { max: FIELD_LIMITS.ACCOUNT_NAME })
          : errors.name && $t('auth.validation.required')
      "
    >
      <input
        id="account-name"
        v-model="name"
        v-bind="nameAttrs"
        v-autofocus="isEdit"
        type="text"
        :maxlength="FIELD_LIMITS.ACCOUNT_NAME"
        class="form-control"
        :class="{ 'is-invalid': errors.name }"
      />
    </FormField>

    <FormField
      :label="$t('accounts.currency')"
      for="account-currency"
      :error="!isEdit && errors.currency ? $t('accounts.validation.currency') : undefined"
    >
      <p v-if="isEdit" id="account-currency" class="form-control-plaintext">
        {{ selectedCurrencyLabel }}
      </p>
      <select
        v-else
        id="account-currency"
        v-model="currency"
        v-bind="currencyAttrs"
        class="form-select"
        :class="{ 'is-invalid': errors.currency }"
      >
        <option value="">{{ $t('accounts.chooseCurrency') }}</option>
        <option v-for="option in currencyOptions" :key="option.code" :value="option.code">
          {{ option.code }} — {{ option.name }}
        </option>
      </select>
    </FormField>

    <FormField
      v-if="!isEdit"
      :label="$t('accounts.initialBalance')"
      for="account-initial-balance"
      :error="errors.initialBalance && $t('accounts.validation.initialBalance')"
    >
      <MoneyInput
        id="account-initial-balance"
        v-model="initialBalance"
        v-bind="initialBalanceAttrs"
        :symbol="initialBalanceCurrencySymbol"
        :invalid="!!errors.initialBalance"
      />
    </FormField>

    <template #actions>
      <button type="submit" class="btn btn-primary" :disabled="isSubmitting">
        {{ $t('accounts.submit') }}
      </button>
    </template>
  </AppDialog>
</template>
