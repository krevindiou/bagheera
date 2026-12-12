<script setup lang="ts">
import { FIELD_LIMITS } from '@bagheera/reference-data';
import { useField, useForm } from 'vee-validate';
import { toTypedSchema } from '../../composables/toTypedSchema';
import { nextTick, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { apiClient } from '../../api/client';
import { errorMessage } from '../../api/errorMessage';
import FormDrawer from '../../components/FormDrawer.vue';
import FormField from '../../components/FormField.vue';
import TagsInput from '../../components/TagsInput.vue';
import { focusFirstInvalid } from '../../composables/focusFirstInvalid';
import { useConfirm } from '../../composables/useConfirm';
import { useToast } from '../../composables/useToast';
import { useSessionStore } from '../../stores/session.store';
import type { Account, Bank } from '../accounts/accounts.types';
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
    accountId: string;
    categories: Category[];
    paymentMethods: PaymentMethod[];
    accounts: Account[];
    banks?: Bank[];
    operation?: Operation | null;
    // The member's known tags, suggested while typing one.
    tagSuggestions?: string[];
  }>(),
  { banks: () => [], operation: null, tagSuggestions: () => [] },
);
const emit = defineEmits<{ saved: []; savedAndNew: []; deleted: []; cancel: [] }>();

const { push: toast } = useToast();
const { confirm } = useConfirm();
const { t } = useI18n();
const session = useSessionStore();

const fields = ref<InstanceType<typeof OperationFields> | null>(null);
const isDeleting = ref(false);

function formValues(operation: Operation | null): TaggedOperationFormValues {
  return {
    ...entryFormValues(operation, session.member?.timeZone),
    tags: operation?.tags ?? [],
  };
}

const { handleSubmit, isSubmitting, resetForm } = useForm<
  TaggedOperationFormValues,
  TaggedOperationForm
>({
  validationSchema: toTypedSchema(taggedOperationSchema),
  initialValues: formValues(props.operation),
});
const { value: tags } = useField<string[]>('tags');

async function submitForm(submitted: TaggedOperationForm): Promise<boolean> {
  const body = { ...entryRequestFields(props.accountId, submitted), tags: submitted.tags };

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
    emit('saved');
  }
}, focusFirstInvalid);

// Creation form only: saves and immediately returns to a fresh creation
// form for the same account, instead of closing, focused on its first field.
const onSubmitAndNew = handleSubmit(async (submitted) => {
  if (await submitForm(submitted)) {
    resetForm({ values: formValues(null) });
    emit('savedAndNew');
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
  <FormDrawer
    :title="$t(props.operation ? 'operations.editTitle' : 'operations.createTitle')"
    novalidate
    @submit="onSubmit"
    @close="emit('cancel')"
  >
    <OperationFields
      ref="fields"
      id-prefix="operation"
      :account-id="accountId"
      :categories="categories"
      :payment-methods="paymentMethods"
      :accounts="accounts"
      :banks="banks"
      :stored-transfer-account-id="operation?.transferAccountId"
      :value-date-label="$t('operations.valueDate')"
    >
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
  </FormDrawer>
</template>
