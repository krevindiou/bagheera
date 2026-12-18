<script setup lang="ts">
import { FIELD_LIMITS } from '@bagheera/reference-data';
import { watch } from 'vue';
import { useForm } from 'vee-validate';
import { toTypedSchema } from '../../composables/toTypedSchema';
import { useI18n } from 'vue-i18n';
import { apiClient } from '../../api/client';
import { errorMessage } from '../../api/errorMessage';
import FormField from '../../components/FormField.vue';
import AppDialog from '../../components/AppDialog.vue';
import { focusFirstInvalid } from '../../composables/focusFirstInvalid';
import { useToast } from '../../composables/useToast';
import { bankChoiceSchema, type BankChoiceForm } from './accounts.schemas';
import type { Bank } from './accounts.types';

// "New account" step one: pick an active bank or name a new one.
const props = defineProps<{ banks: Bank[] }>();
const emit = defineEmits<{ chosen: [bankId: string]; cancel: [] }>();

const { push: toast } = useToast();
const { t } = useI18n();

const { defineField, handleSubmit, errors, isSubmitting, meta } = useForm<BankChoiceForm>({
  validationSchema: toTypedSchema(bankChoiceSchema),
  initialValues: { bankId: '', bankName: '' },
});
const [bankId, bankIdAttrs] = defineField('bankId');
const [bankName, bankNameAttrs] = defineField('bankName');

// The two options are mutually exclusive — selecting one clears the
// other as the member interacts with the form, not only at submit.
watch(bankId, (value) => {
  if (value) bankName.value = '';
});
watch(bankName, (value) => {
  if (value) bankId.value = '';
});

const onSubmit = handleSubmit(async (values) => {
  if (values.bankId) {
    emit('chosen', values.bankId);
    return;
  }

  const { data, error, response } = await apiClient.POST('/banks/choice', {
    body: { name: values.bankName },
  });
  if (!response.ok) {
    toast(errorMessage(error) ?? t('accounts.genericError'), 'error');
    return;
  }
  toast(t('accounts.bankSaved'), 'success');
  emit('chosen', data!.id);
}, focusFirstInvalid);
</script>

<template>
  <AppDialog
    :dirty="meta.dirty"
    :title="$t('accounts.addAccount')"
    novalidate
    @submit="onSubmit"
    @close="emit('cancel')"
  >
    <FormField
      v-if="props.banks.length > 0"
      :label="$t('accounts.existingBank')"
      for="account-bank-id"
    >
      <select
        id="account-bank-id"
        v-model="bankId"
        v-bind="bankIdAttrs"
        v-autofocus
        class="form-select"
        :class="{ 'is-invalid': errors.bankId }"
      >
        <option value="">{{ $t('accounts.chooseBank') }}</option>
        <option v-for="bank in props.banks" :key="bank.id" :value="bank.id">
          {{ bank.name }}
        </option>
      </select>
    </FormField>

    <FormField
      :label="props.banks.length > 0 ? $t('accounts.newBankName') : $t('accounts.bankNameLabel')"
      for="account-bank-name"
      :error="
        errors.bankName === 'tooLong'
          ? $t('auth.validation.maxLength', { max: FIELD_LIMITS.BANK_NAME })
          : errors.bankName &&
            (props.banks.length > 0
              ? $t('accounts.validation.bankChoiceRequired')
              : $t('accounts.validation.bankNameRequired'))
      "
    >
      <input
        id="account-bank-name"
        v-model="bankName"
        v-bind="bankNameAttrs"
        v-autofocus="props.banks.length === 0"
        type="text"
        :maxlength="FIELD_LIMITS.BANK_NAME"
        class="form-control"
        :class="{ 'is-invalid': errors.bankName }"
        :disabled="!!bankId"
      />
    </FormField>

    <template #actions>
      <button type="submit" class="btn btn-primary" :disabled="isSubmitting">
        {{ $t('accounts.next') }}
      </button>
    </template>
  </AppDialog>
</template>
