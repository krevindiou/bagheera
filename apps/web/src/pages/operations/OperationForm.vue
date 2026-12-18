<script setup lang="ts">
import { FIELD_LIMITS } from '@bagheera/reference-data';
import { useField, useForm } from 'vee-validate';
import { toTypedSchema } from '../../composables/toTypedSchema';
import { computed, nextTick, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { apiClient } from '../../api/client';
import { errorMessage } from '../../api/errorMessage';
import AccountOptions from '../../components/AccountOptions.vue';
import AppDialog from '../../components/AppDialog.vue';
import FormField from '../../components/FormField.vue';
import TagsInput from '../../components/TagsInput.vue';
import { focusFirstInvalid } from '../../composables/focusFirstInvalid';
import { useConfirm } from '../../composables/useConfirm';
import { useToast } from '../../composables/useToast';
import { useSessionStore } from '../../stores/session.store';
import type { Account, Bank } from '../accounts/accounts.types';
import { accountLabel, groupAccountsByBank } from '../../domain/accounts';
import { deleteConfirmKey } from './deleteConfirm';
import { entryFormValues, entryRequestFields } from './entryForm';
import OperationFields from './OperationFields.vue';
import {
  taggedOperationSchema,
  type TaggedOperationForm,
  type TaggedOperationFormValues,
} from './operations.schemas';
import type { Category, Operation, PaymentMethod } from '../../domain/referenceData';

const props = withDefaults(
  defineProps<{
    // The account to save on; with `selectableAccounts`, only the default
    // choice of the account select a new operation shows.
    accountId?: string;
    categories: Category[];
    paymentMethods: PaymentMethod[];
    accounts: Account[];
    banks?: Bank[];
    operation?: Operation | null;
    // The member's known tags, suggested while typing one.
    tagSuggestions?: string[];
    // Creation only: the accounts the member may pick from (the global
    // "New operation"); none keeps the form on `accountId`.
    selectableAccounts?: Account[];
  }>(),
  {
    accountId: undefined,
    banks: () => [],
    operation: null,
    tagSuggestions: () => [],
    selectableAccounts: undefined,
  },
);
// saved / savedAndNew carry the account saved on.
const emit = defineEmits<{
  saved: [accountId: string];
  savedAndNew: [accountId: string];
  deleted: [];
  cancel: [];
}>();

const accountChoices = computed(() => (props.operation ? undefined : props.selectableAccounts));
const chosenAccountId = ref(
  accountChoices.value?.some((a) => a.id === props.accountId)
    ? props.accountId!
    : (accountChoices.value?.[0]?.id ?? ''),
);
// The account the form saves on.
const formAccountId = computed(() =>
  accountChoices.value ? chosenAccountId.value : (props.accountId ?? ''),
);
const accountGroups = computed(() =>
  groupAccountsByBank(accountChoices.value ?? [], props.banks).map(({ bank, accounts }) => ({
    label: bank,
    options: accounts.map((a) => ({ value: a.id, label: accountLabel(a, props.banks) })),
  })),
);

const { push: toast } = useToast();
const { confirm } = useConfirm();
const { t } = useI18n();
const session = useSessionStore();

const fields = ref<InstanceType<typeof OperationFields> | null>(null);
// A new entry starts at the amount, the one field always typed.
onMounted(() => {
  if (!props.operation) fields.value?.focus();
});
const isDeleting = ref(false);

function formValues(operation: Operation | null): TaggedOperationFormValues {
  return {
    ...entryFormValues(operation, session.member?.timeZone),
    tags: operation?.tags ?? [],
  };
}

const { handleSubmit, isSubmitting, resetForm, meta } = useForm<
  TaggedOperationFormValues,
  TaggedOperationForm
>({
  validationSchema: toTypedSchema(taggedOperationSchema),
  initialValues: formValues(props.operation),
});
const { value: tags } = useField<string[]>('tags');

async function submitForm(submitted: TaggedOperationForm): Promise<boolean> {
  const body = { ...entryRequestFields(formAccountId.value, submitted), tags: submitted.tags };

  const { error, response } = props.operation
    ? await apiClient.PATCH('/operations/{id}', {
        params: { path: { id: props.operation.id } },
        body,
      })
    : await apiClient.POST('/operations', { body });

  if (!response.ok) {
    toast(errorMessage(error) ?? t('operations.genericError'), 'error');
    return false;
  }

  toast(t('operations.saved'), 'success');
  return true;
}

const onSubmit = handleSubmit(async (submitted) => {
  if (await submitForm(submitted)) {
    emit('saved', formAccountId.value);
  }
}, focusFirstInvalid);

// Creation form only: saves and immediately returns to a fresh creation
// form for the same account, instead of closing, focused on the amount.
const onSubmitAndNew = handleSubmit(async (submitted) => {
  if (await submitForm(submitted)) {
    resetForm({ values: formValues(null) });
    emit('savedAndNew', formAccountId.value);
    await nextTick();
    fields.value?.focus();
  }
}, focusFirstInvalid);

// There's no single-operation delete route; the batch one with a single id
// does the same job (ownership-scoped, same business rules) without a
// second server endpoint to maintain.
async function onDelete() {
  if (!props.operation) return;

  const confirmed = await confirm({
    body: t(deleteConfirmKey([props.operation]), 1),
    confirmLabel: t('common.delete'),
    danger: true,
  });
  if (!confirmed) return;

  isDeleting.value = true;
  const { data, error, response } = await apiClient.POST('/operations/batch/delete', {
    body: { ids: [props.operation.id] },
  });
  isDeleting.value = false;

  if (!response.ok || !data?.deletedCount) {
    toast(errorMessage(error) ?? t('operations.genericError'), 'error');
    return;
  }

  toast(t('operations.deleted'), 'success');
  emit('deleted');
}
</script>

<template>
  <AppDialog
    :title="$t(props.operation ? 'operations.editTitle' : 'operations.createTitle')"
    :dirty="meta.dirty"
    novalidate
    @submit="onSubmit"
    @close="emit('cancel')"
  >
    <OperationFields
      ref="fields"
      id-prefix="operation"
      :account-id="formAccountId"
      :categories="categories"
      :payment-methods="paymentMethods"
      :accounts="accounts"
      :banks="banks"
      :stored-transfer-account-id="operation?.transferAccountId"
      :value-date-label="$t('operations.valueDate')"
    >
      <template v-if="accountChoices" #after-payment-method>
        <FormField :label="$t('operations.account')" for="operation-account">
          <select id="operation-account" v-model="chosenAccountId" class="form-select">
            <AccountOptions :groups="accountGroups" />
          </select>
        </FormField>
      </template>
      <template #end>
        <FormField
          :label="$t('operations.tags')"
          for="operation-tags"
          :hint="$t('operations.tagsHint', { max: FIELD_LIMITS.TAGS_PER_OPERATION })"
        >
          <TagsInput id="operation-tags" v-model="tags" :suggestions="tagSuggestions" />
        </FormField>
      </template>
    </OperationFields>

    <template #actions>
      <button type="submit" class="btn btn-primary" :disabled="isSubmitting">
        {{ $t('operations.submit') }}
      </button>
      <button
        v-if="!props.operation"
        type="button"
        class="btn btn-outline-primary"
        :disabled="isSubmitting"
        @click="onSubmitAndNew"
      >
        {{ $t('operations.submitAndNew') }}
      </button>
      <button
        v-if="props.operation"
        type="button"
        class="btn btn-outline-danger"
        :disabled="isSubmitting || isDeleting"
        @click="onDelete"
      >
        {{ $t('common.delete') }}
      </button>
    </template>
  </AppDialog>
</template>
