<script setup lang="ts">
import { FIELD_LIMITS } from '@bagheera/reference-data';
import { computed, ref } from 'vue';
import { useForm } from 'vee-validate';
import { toTypedSchema } from '../../composables/toTypedSchema';
import { useI18n } from 'vue-i18n';
import { apiClient } from '../../api/client';
import { errorMessage } from '../../api/errorMessage';
import BankLogo from '../../components/BankLogo.vue';
import FormField from '../../components/FormField.vue';
import AppDialog from '../../components/AppDialog.vue';
import { BankLogoError, resizeBankLogo } from '../../domain/bankLogo';
import { focusFirstInvalid } from '../../composables/focusFirstInvalid';
import { useToast } from '../../composables/useToast';
import { editBankSchema, type EditBankForm } from './accounts.schemas';
import type { Bank } from './accounts.types';

const props = defineProps<{ bank: Bank }>();
const emit = defineEmits<{ saved: []; cancel: [] }>();

const { push: toast } = useToast();
const { t } = useI18n();

const { defineField, handleSubmit, errors, isSubmitting, meta } = useForm<EditBankForm>({
  validationSchema: toTypedSchema(editBankSchema),
  initialValues: { name: props.bank.name },
});
const [name, nameAttrs] = defineField('name');

// The logo is picked, previewed and sent with the name on save; `undefined`
// in the body keeps the current one, `null` removes it.
const logo = ref(props.bank.logo ?? null);
const logoError = ref<string>();
const logoChanged = computed(() => logo.value !== (props.bank.logo ?? null));

async function onLogoPicked(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    logo.value = await resizeBankLogo(file);
    logoError.value = undefined;
  } catch (error) {
    logoError.value =
      error instanceof BankLogoError && error.reason === 'tooLarge'
        ? t('accounts.bankLogoTooLarge')
        : t('accounts.bankLogoUnreadable');
  }
}

const onSubmit = handleSubmit(async (values) => {
  const { error, response } = await apiClient.PATCH('/banks/{id}', {
    params: { path: { id: props.bank.id } },
    body: logoChanged.value ? { ...values, logo: logo.value } : values,
  });
  if (!response.ok) {
    toast(errorMessage(error) ?? t('accounts.genericError'), 'error');
    return;
  }
  toast(t('accounts.bankSaved'), 'success');
  emit('saved');
}, focusFirstInvalid);
</script>

<template>
  <AppDialog
    :dirty="meta.dirty || logoChanged"
    :title="$t('accounts.editBankTitle')"
    novalidate
    @submit="onSubmit"
    @close="emit('cancel')"
  >
    <FormField
      :label="$t('accounts.bankNameLabel')"
      for="bank-name"
      :error="
        errors.name === 'tooLong'
          ? $t('auth.validation.maxLength', { max: FIELD_LIMITS.BANK_NAME })
          : errors.name && $t('auth.validation.required')
      "
    >
      <input
        id="bank-name"
        v-model="name"
        v-bind="nameAttrs"
        v-autofocus
        type="text"
        :maxlength="FIELD_LIMITS.BANK_NAME"
        class="form-control"
        :class="{ 'is-invalid': errors.name }"
      />
    </FormField>

    <FormField :label="$t('accounts.bankLogoLabel')" for="bank-logo" :error="logoError">
      <div class="d-flex align-items-center gap-3">
        <BankLogo :bank="{ name, logo }" :size="48" />
        <input
          id="bank-logo"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          class="form-control"
          :class="{ 'is-invalid': logoError }"
          @change="onLogoPicked"
        />
        <button
          v-if="logo"
          type="button"
          class="btn btn-outline-secondary"
          data-testid="bank-logo-remove"
          @click="logo = null"
        >
          {{ $t('accounts.bankLogoRemove') }}
        </button>
      </div>
    </FormField>

    <template #actions>
      <button type="submit" class="btn btn-primary" :disabled="isSubmitting">
        {{ $t('accounts.submit') }}
      </button>
    </template>
  </AppDialog>
</template>
