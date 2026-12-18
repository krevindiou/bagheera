<script setup lang="ts">
import { useFieldValue, useForm } from 'vee-validate';
import { toTypedSchema } from '../../composables/toTypedSchema';
import { FIELD_LIMITS, MAX_VALUE_DATE, MIN_VALUE_DATE } from '@bagheera/reference-data';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { apiClient } from '../../api/client';
import { errorMessage } from '../../api/errorMessage';
import AppDialog from '../../components/AppDialog.vue';
import FormField from '../../components/FormField.vue';
import { focusFirstInvalid } from '../../composables/focusFirstInvalid';
import { useConfirm } from '../../composables/useConfirm';
import { useToast } from '../../composables/useToast';
import { useSessionStore } from '../../stores/session.store';
import type { Account, Bank } from '../accounts/accounts.types';
import { entryFormValues, entryRequestFields } from '../operations/entryForm';
import OperationFields from '../operations/OperationFields.vue';
import { today, valueDateRange } from '../../domain/money';
import type { Category, PaymentMethod } from '../../domain/referenceData';
import {
  schedulerSchema,
  type SchedulerForm,
  type SchedulerFormValues,
} from './schedulers.schemas';
import type { Scheduler } from './schedulers.types';

const props = withDefaults(
  defineProps<{
    accountId: string;
    categories: Category[];
    paymentMethods: PaymentMethod[];
    accounts: Account[];
    banks?: Bank[];
    scheduler?: Scheduler | null;
  }>(),
  { banks: () => [], scheduler: null },
);
const emit = defineEmits<{ saved: []; deleted: []; cancel: [] }>();

const { push: toast } = useToast();
const { confirm } = useConfirm();
const { t, locale } = useI18n();
const session = useSessionStore();
const isDeleting = ref(false);

function initialValues(): SchedulerFormValues {
  const s = props.scheduler;
  return {
    ...entryFormValues(s, session.member?.timeZone),
    limitDate: s?.limitDate ?? undefined,
    frequencyUnit: s?.frequencyUnit ?? 'month',
    frequencyValue: s?.frequencyValue ?? 1,
    active: s?.active ?? true,
  };
}

// The fields shared with the operation form live in OperationFields; only
// the scheduler's own (frequency, limit date, active) are bound here.
const { defineField, handleSubmit, errors, isSubmitting, meta } = useForm<
  SchedulerFormValues,
  SchedulerForm
>({
  validationSchema: toTypedSchema(schedulerSchema),
  initialValues: initialValues(),
});
const [limitDate, limitDateAttrs] = defineField('limitDate');
const [frequencyUnit, frequencyUnitAttrs] = defineField('frequencyUnit');
const [frequencyValue, frequencyValueAttrs] = defineField('frequencyValue');
const [active, activeAttrs] = defineField('active');

// Read, not redefined: the field itself lives in OperationFields.
const valueDate = useFieldValue<string>('valueDate');
// Editing an existing scheduler: whether a past date would add occurrences
// depends on its generation cursor, which the client never sees, so the
// hint only shows on creation.
const showPastOccurrencesHint = computed(
  () => !props.scheduler && !!valueDate.value && valueDate.value < today(session.member?.timeZone),
);

const onSubmit = handleSubmit(async (submitted) => {
  const body = {
    ...entryRequestFields(props.accountId, submitted),
    limitDate: submitted.limitDate,
    frequencyUnit: submitted.frequencyUnit,
    frequencyValue: submitted.frequencyValue,
    active: submitted.active,
  };

  const { data, error, response } = props.scheduler
    ? await apiClient.PATCH('/schedulers/{id}', {
        params: { path: { id: props.scheduler.id } },
        body,
      })
    : await apiClient.POST('/schedulers', { body });

  if (!response.ok) {
    toast(errorMessage(error) ?? t('schedulers.genericError'), 'error');
    return;
  }

  // Past or today's occurrences are added right after the save; say how
  // many, so a backfill isn't a surprise in the operations list.
  const added = data?.occurrencesDue ?? 0;
  const saved = props.scheduler ? 'schedulers.updated' : 'schedulers.created';
  toast(added > 0 ? t('schedulers.savedWithOccurrences', added) : t(saved), 'success');
  emit('saved');
}, focusFirstInvalid);

async function onDelete() {
  if (!props.scheduler) return;

  const confirmed = await confirm({
    body: t('schedulers.batch.confirmDelete', 1),
    confirmLabel: t('common.delete'),
    danger: true,
  });
  if (!confirmed) return;

  isDeleting.value = true;
  const { error, response } = await apiClient.DELETE('/schedulers/{id}', {
    params: { path: { id: props.scheduler.id } },
  });
  isDeleting.value = false;

  if (!response.ok) {
    toast(errorMessage(error) ?? t('schedulers.genericError'), 'error');
    return;
  }

  toast(t('schedulers.deleted'), 'success');
  emit('deleted');
}
</script>

<template>
  <AppDialog
    :title="$t(props.scheduler ? 'schedulers.editTitle' : 'schedulers.createTitle')"
    :dirty="meta.dirty"
    novalidate
    @submit="onSubmit"
    @close="emit('cancel')"
  >
    <OperationFields
      id-prefix="scheduler"
      :account-id="accountId"
      :categories="categories"
      :payment-methods="paymentMethods"
      :accounts="accounts"
      :banks="banks"
      :stored-transfer-account-id="scheduler?.transferAccountId"
      :value-date-label="$t('schedulers.firstOccurrence')"
      hide-yesterday
      :value-date-hint="showPastOccurrencesHint ? $t('schedulers.pastOccurrencesHint') : undefined"
    >
      <template #after-value-date>
        <div class="row">
          <FormField
            class="col"
            :label="$t('schedulers.every')"
            for="scheduler-frequency-value"
            :error="
              errors.frequencyValue &&
              $t('schedulers.validation.frequencyValue', { max: FIELD_LIMITS.FREQUENCY_VALUE })
            "
          >
            <input
              id="scheduler-frequency-value"
              v-model="frequencyValue"
              v-bind="frequencyValueAttrs"
              type="number"
              min="1"
              :max="FIELD_LIMITS.FREQUENCY_VALUE"
              step="1"
              class="form-control"
              :class="{ 'is-invalid': errors.frequencyValue }"
            />
          </FormField>
          <FormField
            class="col"
            :label="$t('schedulers.frequencyUnit')"
            for="scheduler-frequency-unit"
          >
            <select
              id="scheduler-frequency-unit"
              v-model="frequencyUnit"
              v-bind="frequencyUnitAttrs"
              class="form-select"
            >
              <option value="day">{{ $t('schedulers.units.day') }}</option>
              <option value="week">{{ $t('schedulers.units.week') }}</option>
              <option value="month">{{ $t('schedulers.units.month') }}</option>
              <option value="year">{{ $t('schedulers.units.year') }}</option>
            </select>
          </FormField>
        </div>

        <FormField
          :label="$t('schedulers.limitDate')"
          for="scheduler-limit-date"
          :error="
            errors.limitDate === 'beforeValueDate'
              ? $t('schedulers.validation.limitDateBeforeValueDate')
              : errors.limitDate && $t('operations.validation.valueDate', valueDateRange())
          "
        >
          <input
            id="scheduler-limit-date"
            v-model="limitDate"
            v-bind="limitDateAttrs"
            type="date"
            :min="MIN_VALUE_DATE"
            :max="MAX_VALUE_DATE"
            :lang="locale"
            class="form-control"
            :class="{ 'is-invalid': errors.limitDate }"
          />
        </FormField>
      </template>

      <template #after-payment-method>
        <div class="mb-3 form-check">
          <input
            id="scheduler-active"
            v-model="active"
            v-bind="activeAttrs"
            type="checkbox"
            class="form-check-input"
          />
          <label class="form-check-label" for="scheduler-active">{{
            $t('schedulers.active')
          }}</label>
        </div>
      </template>
    </OperationFields>

    <template #actions>
      <button type="submit" class="btn btn-primary" :disabled="isSubmitting">
        {{ $t('operations.submit') }}
      </button>
      <button
        v-if="props.scheduler"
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
