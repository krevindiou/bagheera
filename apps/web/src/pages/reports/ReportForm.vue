<script setup lang="ts">
import { computed } from 'vue';
import { useForm } from 'vee-validate';
import { toTypedSchema } from '../../composables/toTypedSchema';
import {
  FIELD_LIMITS,
  MAX_VALUE_DATE,
  MIN_VALUE_DATE,
  type ReportType,
} from '@bagheera/reference-data';
import { useI18n } from 'vue-i18n';
import { apiClient } from '../../api/client';
import { errorMessage } from '../../api/errorMessage';
import FormField from '../../components/FormField.vue';
import CategorySelect from '../../components/CategorySelect.vue';
import CheckboxList from '../../components/CheckboxList.vue';
import AppDialog from '../../components/AppDialog.vue';
import { focusFirstInvalid } from '../../composables/focusFirstInvalid';
import { useThirdPartyAutocomplete } from '../../composables/useThirdPartyAutocomplete';
import { useToast } from '../../composables/useToast';
import type { Account, Bank } from '../accounts/accounts.types';
import { groupAccountsByBank } from '../../domain/accounts';
import {
  groupCategories,
  MAX_SIGNIFICANT_RESULTS_NUMBER,
  type Category,
} from '../../domain/referenceData';
import { reportSchema, type ReportForm } from './reports.schemas';
import type { Report } from './reports.types';

const props = defineProps<{
  accounts: Account[];
  banks: Bank[];
  categories: Category[];
  report?: Report | null;
  defaultType?: ReportType;
  // The member's known tags, offered as a filter when there are any.
  tags?: string[];
}>();

// A report spans debit and credit, so every category is offered.
const groupedCategories = computed(() => groupCategories(props.categories));
const accountItems = computed(() =>
  groupAccountsByBank(props.accounts, props.banks).flatMap(({ bank, accounts }) =>
    accounts.map((a) => ({ id: a.id, label: a.name, group: bank })),
  ),
);
// A saved tag no operation bears any more stays listed, so it can be
// unticked. Merged case-insensitively, as the API compares tags, with the
// saved spelling winning so its box shows ticked.
const tagItems = computed(() =>
  [
    ...new Map(
      [...(props.tags ?? []), ...(props.report?.tags ?? [])].map((tag) => [tag.toLowerCase(), tag]),
    ).values(),
  ].map((tag) => ({ id: tag, label: tag })),
);
// `saved` carries the report's id: a new one comes back with the answer.
const emit = defineEmits<{ saved: [reportId: string]; cancel: [] }>();

const { push: toast } = useToast();
const { t, locale } = useI18n();

function initialValues(): ReportForm {
  const r = props.report;
  if (!r) {
    return {
      type: props.defaultType ?? 'sum',
      title: '',
      homepage: false,
      valueDateStart: undefined,
      valueDateEnd: undefined,
      thirdParties: undefined,
      accountIds: [],
      categoryIds: [],
      tags: [],
      reconciledOnly: undefined,
      periodGrouping: 'year',
      dataGrouping: props.defaultType === 'distribution' ? 'category' : undefined,
      significantResultsNumber: props.defaultType === 'distribution' ? 5 : undefined,
    };
  }
  return {
    type: r.type,
    title: r.title,
    homepage: r.homepage,
    valueDateStart: r.valueDateStart ?? undefined,
    valueDateEnd: r.valueDateEnd ?? undefined,
    thirdParties: r.thirdParties ?? undefined,
    accountIds: r.accountIds,
    categoryIds: r.categoryIds,
    tags: r.tags,
    reconciledOnly: r.reconciledOnly ?? undefined,
    periodGrouping: r.periodGrouping ?? undefined,
    dataGrouping: r.dataGrouping ?? undefined,
    significantResultsNumber: r.significantResultsNumber ?? undefined,
  };
}

const { defineField, handleSubmit, errors, isSubmitting, meta } = useForm<ReportForm>({
  validationSchema: toTypedSchema(reportSchema),
  initialValues: initialValues(),
});
const [title, titleAttrs] = defineField('title');
const [homepage, homepageAttrs] = defineField('homepage');
const [valueDateStart, valueDateStartAttrs] = defineField('valueDateStart');
const [valueDateEnd, valueDateEndAttrs] = defineField('valueDateEnd');
const [thirdParties, thirdPartiesAttrs] = defineField('thirdParties');
const { suggestions } = useThirdPartyAutocomplete(thirdParties);
const [accountIds, accountIdsAttrs] = defineField('accountIds');
const [categoryIds, categoryIdsAttrs] = defineField('categoryIds');
const [selectedTags, selectedTagsAttrs] = defineField('tags');
const [reconciledOnly, reconciledOnlyAttrs] = defineField('reconciledOnly');
const [periodGrouping, periodGroupingAttrs] = defineField('periodGrouping');
const [dataGrouping, dataGroupingAttrs] = defineField('dataGrouping');
const [significantResultsNumber, significantResultsNumberAttrs] = defineField(
  'significantResultsNumber',
);

const reportType = props.report?.type ?? props.defaultType ?? 'sum';

const onSubmit = handleSubmit(async (submitted) => {
  const body = {
    type: submitted.type,
    title: submitted.title,
    homepage: submitted.homepage,
    valueDateStart: submitted.valueDateStart,
    valueDateEnd: submitted.valueDateEnd,
    thirdParties: submitted.thirdParties,
    accountIds: submitted.accountIds,
    categoryIds: submitted.categoryIds,
    tags: submitted.tags,
    reconciledOnly: submitted.reconciledOnly || undefined,
    periodGrouping: submitted.periodGrouping,
    dataGrouping: submitted.dataGrouping,
    significantResultsNumber: submitted.significantResultsNumber,
  };

  const result = props.report
    ? await apiClient.PATCH('/reports/{id}', {
        params: { path: { id: props.report.id } },
        body,
      })
    : await apiClient.POST('/reports', { body });
  const savedId = props.report?.id ?? (result.data as { report?: Report } | undefined)?.report?.id;

  if (!result.response.ok || !savedId) {
    toast(errorMessage(result.error) ?? t('reports.genericError'), 'error');
    return;
  }

  toast(t('reports.saved'), 'success');
  emit('saved', savedId);
}, focusFirstInvalid);
</script>

<template>
  <AppDialog
    :title="$t(props.report ? 'reports.editTitle' : 'reports.createTitle')"
    :subtitle="$t(`reports.typeHint.${reportType}`)"
    :dirty="meta.dirty"
    novalidate
    @submit="onSubmit"
    @close="emit('cancel')"
  >
    <FormField
      :label="$t('reports.reportTitle')"
      for="report-title"
      :error="
        errors.title === 'tooLong'
          ? $t('auth.validation.maxLength', { max: FIELD_LIMITS.REPORT_TITLE })
          : errors.title && $t('auth.validation.required')
      "
    >
      <input
        id="report-title"
        v-model="title"
        v-bind="titleAttrs"
        v-autofocus
        type="text"
        :maxlength="FIELD_LIMITS.REPORT_TITLE"
        class="form-control"
        :class="{ 'is-invalid': errors.title }"
      />
    </FormField>

    <div class="row">
      <FormField class="col" :label="$t('reports.dateFrom')" for="report-value-date-start">
        <input
          id="report-value-date-start"
          v-model="valueDateStart"
          v-bind="valueDateStartAttrs"
          type="date"
          :min="MIN_VALUE_DATE"
          :max="MAX_VALUE_DATE"
          :lang="locale"
          class="form-control"
        />
      </FormField>
      <FormField
        class="col"
        :label="$t('reports.dateTo')"
        for="report-value-date-end"
        :error="errors.valueDateEnd && $t('common.dateRangeInvalid')"
      >
        <input
          id="report-value-date-end"
          v-model="valueDateEnd"
          v-bind="valueDateEndAttrs"
          type="date"
          :min="MIN_VALUE_DATE"
          :max="MAX_VALUE_DATE"
          :lang="locale"
          class="form-control"
          :class="{ 'is-invalid': errors.valueDateEnd }"
        />
      </FormField>
    </div>

    <FormField
      :label="$t('operations.thirdParty')"
      for="report-third-parties"
      :hint="$t('reports.thirdPartiesHint')"
    >
      <input
        id="report-third-parties"
        v-model="thirdParties"
        v-bind="thirdPartiesAttrs"
        type="text"
        list="report-third-party-suggestions"
        :maxlength="FIELD_LIMITS.REPORT_THIRD_PARTIES"
        autocomplete="off"
        class="form-control"
      />
      <datalist id="report-third-party-suggestions">
        <option v-for="s in suggestions" :key="s.thirdParty" :value="s.thirdParty" />
      </datalist>
    </FormField>

    <FormField
      :label="$t('operations.category')"
      for="report-categories"
      :hint="$t('reports.categoriesHint')"
    >
      <CategorySelect
        id="report-categories"
        v-model="categoryIds"
        v-bind="categoryIdsAttrs"
        multiple
        :groups="groupedCategories"
        :all-categories="props.categories"
      />
    </FormField>

    <FormField
      v-if="tagItems.length"
      :label="$t('operations.tags')"
      for="report-tags"
      :hint="$t('reports.tagsHint')"
    >
      <CheckboxList
        id="report-tags"
        v-model="selectedTags"
        v-bind="selectedTagsAttrs"
        :items="tagItems"
      />
    </FormField>

    <FormField
      :label="$t('reports.accounts')"
      for="report-accounts"
      :hint="$t('reports.accountsHint')"
    >
      <CheckboxList
        id="report-accounts"
        v-model="accountIds"
        v-bind="accountIdsAttrs"
        :items="accountItems"
      />
    </FormField>

    <div class="mb-3 form-check">
      <input
        id="report-reconciled"
        v-model="reconciledOnly"
        v-bind="reconciledOnlyAttrs"
        type="checkbox"
        class="form-check-input"
      />
      <label class="form-check-label" for="report-reconciled">{{
        $t('reports.reconciledOnly')
      }}</label>
      <div class="form-text">{{ $t('reports.reconciledOnlyHint') }}</div>
    </div>

    <FormField
      v-if="reportType === 'distribution'"
      :label="$t('reports.dataGrouping')"
      for="report-data-grouping"
      :hint="$t('reports.dataGroupingHint')"
    >
      <select
        id="report-data-grouping"
        v-model="dataGrouping"
        v-bind="dataGroupingAttrs"
        class="form-select"
      >
        <option value="category">{{ $t('reports.dataGroupingOptions.category') }}</option>
        <option value="third_party">{{ $t('reports.dataGroupingOptions.thirdParty') }}</option>
        <option value="payment_method">
          {{ $t('reports.dataGroupingOptions.paymentMethod') }}
        </option>
      </select>
    </FormField>

    <FormField
      v-if="reportType === 'distribution'"
      :label="$t('reports.significantResultsNumber')"
      for="report-significant-results-number"
      :error="
        errors.significantResultsNumber &&
        $t('reports.significantResultsNumberInvalid', { max: MAX_SIGNIFICANT_RESULTS_NUMBER })
      "
      :hint="$t('reports.significantResultsNumberHint')"
    >
      <input
        id="report-significant-results-number"
        v-model.number="significantResultsNumber"
        v-bind="significantResultsNumberAttrs"
        type="number"
        min="1"
        :max="MAX_SIGNIFICANT_RESULTS_NUMBER"
        class="form-control"
        :class="{ 'is-invalid': errors.significantResultsNumber }"
      />
    </FormField>

    <FormField
      :label="$t('reports.periodGrouping')"
      for="report-period-grouping"
      :hint="
        reportType === 'distribution'
          ? $t('reports.periodGroupingHintDistribution')
          : $t('reports.periodGroupingHint')
      "
    >
      <select
        id="report-period-grouping"
        v-model="periodGrouping"
        v-bind="periodGroupingAttrs"
        class="form-select"
      >
        <option value="month">{{ $t('reports.periods.month') }}</option>
        <option value="quarter">{{ $t('reports.periods.quarter') }}</option>
        <option value="year">{{ $t('reports.periods.year') }}</option>
        <option value="all">{{ $t('reports.periods.all') }}</option>
      </select>
    </FormField>

    <div class="mb-3 form-check">
      <input
        id="report-homepage"
        v-model="homepage"
        v-bind="homepageAttrs"
        type="checkbox"
        class="form-check-input"
      />
      <label class="form-check-label" for="report-homepage">{{ $t('reports.homepage') }}</label>
    </div>

    <template #actions>
      <button type="submit" class="btn btn-primary" :disabled="isSubmitting">
        {{ $t('operations.submit') }}
      </button>
    </template>
  </AppDialog>
</template>
