<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useForm } from 'vee-validate';
import { useI18n } from 'vue-i18n';
import {
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  useRoute,
  useRouter,
  type RouteLocationNormalized,
} from 'vue-router';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import {
  FIELD_LIMITS,
  MAX_VALUE_DATE,
  MIN_VALUE_DATE,
  REPORT_BREAKDOWN_LIMIT,
  REPORT_BREAKDOWNS,
  REPORT_DISPLAYS,
  REPORT_MEASURES,
  REPORT_PERIODS,
  REPORT_RANGES,
} from '@bagheera/reference-data';
import { apiClient } from '../../api/client';
import { errorMessage } from '../../api/errorMessage';
import { invalidateReportData, queryKeys } from '../../api/queryKeys';
import { unwrap } from '../../api/unwrap';
import CategorySelect from '../../components/CategorySelect.vue';
import CheckboxList from '../../components/CheckboxList.vue';
import FormField from '../../components/FormField.vue';
import LoadError from '../../components/LoadError.vue';
import TagsInput from '../../components/TagsInput.vue';
import { focusFirstInvalid } from '../../composables/focusFirstInvalid';
import { useConfirm } from '../../composables/useConfirm';
import {
  useAccountsQuery,
  useBanksQuery,
  useCategoriesQuery,
  useOperationTagsQuery,
} from '../../composables/useReferenceQueries';
import { useThirdPartyAutocomplete } from '../../composables/useThirdPartyAutocomplete';
import { toTypedSchema } from '../../composables/toTypedSchema';
import { useToast } from '../../composables/useToast';
import { groupAccountsByBank } from '../../domain/accounts';
import { groupCategories } from '../../domain/referenceData';
import QuestionPicker from './QuestionPicker.vue';
import ReportResultView from './ReportResultView.vue';
import { categoriesForMeasure, dropIncompatibleCategories } from './categoriesForMeasure';
import { formForQuestion, REPORT_QUESTIONS } from './reportQuestions';
import { reportSchema, scopedReportSchema, type ReportForm } from './reports.schemas';
import type { Report } from './reports.types';
import { reportDefinition, useReportPreview } from './useReportPreview';

// A new report (`reports/new`: the question picker, then the form filled
// from `?question=`) or an existing one (`reports/:id/edit`), with the
// result of the settings shown next to the form as they change.
const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();
const queryClient = useQueryClient();
const { push: toast } = useToast();
const { confirm } = useConfirm();

const reportId = computed(() => (route.name === 'reports-edit' ? String(route.params.id) : null));
const question = computed(() =>
  reportId.value ? null : (REPORT_QUESTIONS.find((q) => q.id === route.query.question) ?? null),
);

// There is no GET /reports/{id}: the edited report comes from the list.
const reportsQuery = useQuery({
  queryKey: queryKeys.reports,
  queryFn: async () => unwrap(await apiClient.GET('/reports')),
  enabled: computed(() => reportId.value !== null),
});
const report = computed(
  () => reportsQuery.data.value?.find((r) => r.id === reportId.value) ?? null,
);
watch(
  () => reportsQuery.data.value,
  (list) => {
    if (list && reportId.value && !report.value) void router.replace({ name: 'reports' });
  },
  { immediate: true },
);

const { accounts } = useAccountsQuery();
const { banks } = useBanksQuery();
const { categories } = useCategoriesQuery();
const { operationTags } = useOperationTagsQuery();

// The question is not stored: only a new report from a question that needs
// a scope requires one.
const schema = computed(() => (question.value?.needsScope ? scopedReportSchema : reportSchema));
const { defineField, handleSubmit, errors, isSubmitting, values, resetForm, meta } =
  useForm<ReportForm>({
    validationSchema: computed(() => toTypedSchema(schema.value)),
  });
const [title, titleAttrs] = defineField('title');
const [homepage, homepageAttrs] = defineField('homepage');
const [measure, measureAttrs] = defineField('measure');
const [display, displayAttrs] = defineField('display');
const [period, periodAttrs] = defineField('period');
const [breakdownBy, breakdownByAttrs] = defineField('breakdownBy');
const [breakdownLimit, breakdownLimitAttrs] = defineField('breakdownLimit');
const [range, rangeAttrs] = defineField('range');
const [dateFrom, dateFromAttrs] = defineField('dateFrom');
const [dateTo, dateToAttrs] = defineField('dateTo');
const [thirdParty, thirdPartyAttrs] = defineField('thirdParty');
const [tags, tagsAttrs] = defineField('tags');
const [accountIds, accountIdsAttrs] = defineField('accountIds');
const [categoryIds, categoryIdsAttrs] = defineField('categoryIds');
const { suggestions } = useThirdPartyAutocomplete(thirdParty);

// A saved report's unused settings are null; the form offers their
// defaults, should the member switch display.
function formFromReport(r: Report): ReportForm {
  return {
    title: r.title,
    homepage: r.homepage,
    measure: r.measure,
    display: r.display,
    period: r.period ?? 'month',
    breakdownBy: r.breakdownBy ?? 'parent_category',
    breakdownLimit: r.breakdownLimit ?? REPORT_BREAKDOWN_LIMIT.DEFAULT,
    range: r.range,
    dateFrom: r.dateFrom ?? undefined,
    dateTo: r.dateTo ?? undefined,
    thirdParty: r.thirdParty ?? undefined,
    tags: r.tags,
    accountIds: r.accountIds,
    categoryIds: r.categoryIds,
  };
}

// Filled once per report or question, not on every refetch of the list,
// which would wipe what the member typed.
const formKey = computed(() => {
  if (reportId.value) return report.value ? `edit:${reportId.value}` : null;
  return question.value ? `new:${question.value.id}` : null;
});
watch(
  formKey,
  (key) => {
    if (!key) return;
    resetForm({
      values: report.value ? formFromReport(report.value) : formForQuestion(question.value!.id, t),
    });
  },
  { immediate: true },
);

// Hidden dates are still validated: an invalid one would block the save.
watch(range, (next, previous) => {
  if (previous !== 'custom' || next === 'custom') return;
  dateFrom.value = undefined;
  dateTo.value = undefined;
});

// Categories of the other side would match nothing: they go, and the
// member is told how many.
watch(measure, (next, previous) => {
  if (!previous || !next || categories.value.length === 0) return;
  const { kept, dropped } = dropIncompatibleCategories(
    categoryIds.value ?? [],
    categories.value,
    next,
  );
  if (dropped === 0) return;
  categoryIds.value = kept;
  toast(t('reports.categoriesDropped', { n: dropped }, dropped), 'info');
});

// The title is not part of the preview: an empty one does not pause it.
const valid = computed(() => schema.value.safeParse({ ...values, title: '-' }).success);
const {
  result: preview,
  error: previewError,
  errorMessage: previewReason,
} = useReportPreview(
  computed(() => values),
  valid,
);

const groupedCategories = computed(() =>
  groupCategories(categoriesForMeasure(categories.value, measure.value ?? 'net')),
);
const accountItems = computed(() =>
  groupAccountsByBank(accounts.value, banks.value).flatMap(({ bank, accounts: list }) =>
    list.map((a) => ({ id: a.id, label: a.name, group: bank })),
  ),
);

// Messages the schema sets are i18n keys; zod's own (an unreadable date)
// read as a missing value.
const errorText = (message: string | undefined) =>
  message && t(message.startsWith('reports.') ? message : 'reports.validation.required');

const cancelTo = computed(() =>
  reportId.value ? { name: 'reports', query: { report: reportId.value } } : { name: 'reports' },
);

// Leaving a changed form asks first, unless it was just saved, no form is
// shown (the question picker), or the way out is a signed-out page (an
// expired session, sign-out), which nothing should hold back.
const saved = ref(false);
async function mayLeave(to: RouteLocationNormalized) {
  if (saved.value || !formKey.value || !meta.value.dirty || !to.meta.requiresAuth) return true;
  return confirm({
    title: t('common.discardTitle'),
    body: t('common.discardBody'),
    confirmLabel: t('common.discard'),
    danger: true,
  });
}
onBeforeRouteLeave(mayLeave);
// Back from the form to the question picker stays on this route. Another
// update of the same form (a language switch) discards nothing.
onBeforeRouteUpdate(
  (to, from) =>
    (to.params.id === from.params.id && to.query.question === from.query.question) || mayLeave(to),
);

const byTitleThenId = (a: Report, b: Report) =>
  a.title.localeCompare(b.title) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const onSubmit = handleSubmit(async (form) => {
  const body = { title: form.title, homepage: form.homepage, ...reportDefinition(form) };
  const id = reportId.value;
  const { data, error, response } = id
    ? await apiClient.PATCH('/reports/{id}', { params: { path: { id } }, body })
    : await apiClient.POST('/reports', { body });
  const savedReport = data?.report;
  if (!response.ok || !savedReport) {
    toast(errorMessage(error) ?? t('reports.genericError'), 'error');
    return;
  }
  toast(t('reports.saved'), 'success');
  // Put in the cached list at once (in the API's order), or the Reports page
  // would show the first report until the list comes back.
  queryClient.setQueryData<Report[]>(
    queryKeys.reports,
    (list) =>
      list && [...list.filter((r) => r.id !== savedReport.id), savedReport].sort(byTitleThenId),
  );
  // Dropped, not only invalidated: if the reload fails, the old settings'
  // figures must not show under the new ones.
  queryClient.removeQueries({ queryKey: queryKeys.reportResult(savedReport.id) });
  await invalidateReportData(queryClient);
  saved.value = true;
  await router.push({ name: 'reports', query: { report: savedReport.id } });
}, focusFirstInvalid);
</script>

<template>
  <div>
    <h1 class="mb-1">{{ $t(reportId ? 'reports.editTitle' : 'reports.createTitle') }}</h1>
    <p v-if="!reportId" class="editor-step">
      {{ $t('reports.step', { step: question ? 2 : 1 }) }}
      <template v-if="question"> · {{ $t(`reports.questions.${question.id}.title`) }} </template>
    </p>

    <template v-if="!reportId && !question">
      <h2 class="editor-pick-title">{{ $t('reports.pickTitle') }}</h2>
      <p class="editor-pick-text">{{ $t('reports.pickText') }}</p>
      <QuestionPicker />
    </template>

    <LoadError v-else-if="reportsQuery.isLoadingError.value" />
    <p v-else-if="!formKey" role="status" class="text-muted">{{ $t('common.loading') }}</p>

    <div v-else class="report-editor">
      <form class="panel report-editor-form" novalidate @submit="onSubmit">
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
            type="text"
            :maxlength="FIELD_LIMITS.REPORT_TITLE"
            class="form-control"
            :class="{ 'is-invalid': errors.title }"
          />
        </FormField>

        <fieldset class="editor-section">
          <legend>{{ $t('reports.sections.operations') }}</legend>
          <FormField
            :label="$t('operations.tags')"
            for="report-tags"
            :hint="$t('reports.tagsHint')"
            :error="errorText(errors.tags)"
          >
            <TagsInput
              id="report-tags"
              v-model="tags"
              v-bind="tagsAttrs"
              :suggestions="operationTags"
            />
          </FormField>

          <FormField
            :label="$t('reports.categories')"
            for="report-categories"
            :hint="$t('reports.categoriesHint')"
          >
            <CategorySelect
              id="report-categories"
              v-model="categoryIds"
              v-bind="categoryIdsAttrs"
              multiple
              :groups="groupedCategories"
              :all-categories="categories"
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

          <FormField :label="$t('reports.thirdParty')" for="report-third-party">
            <input
              id="report-third-party"
              v-model="thirdParty"
              v-bind="thirdPartyAttrs"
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

          <FormField :label="$t('reports.range')" for="report-range">
            <select id="report-range" v-model="range" v-bind="rangeAttrs" class="form-select">
              <option v-for="r in REPORT_RANGES" :key="r" :value="r">
                {{ $t(`reports.ranges.${r}`) }}
              </option>
            </select>
          </FormField>
          <div v-if="range === 'custom'" class="row">
            <FormField
              class="col"
              :label="$t('reports.dateFrom')"
              for="report-date-from"
              :error="errorText(errors.dateFrom)"
            >
              <input
                id="report-date-from"
                v-model="dateFrom"
                v-bind="dateFromAttrs"
                type="date"
                :min="MIN_VALUE_DATE"
                :max="MAX_VALUE_DATE"
                :lang="locale"
                class="form-control"
                :class="{ 'is-invalid': errors.dateFrom }"
              />
            </FormField>
            <FormField
              class="col"
              :label="$t('reports.dateTo')"
              for="report-date-to"
              :hint="$t('reports.dateToHint')"
              :error="errorText(errors.dateTo)"
            >
              <input
                id="report-date-to"
                v-model="dateTo"
                v-bind="dateToAttrs"
                type="date"
                :min="MIN_VALUE_DATE"
                :max="MAX_VALUE_DATE"
                :lang="locale"
                class="form-control"
                :class="{ 'is-invalid': errors.dateTo }"
              />
            </FormField>
          </div>
        </fieldset>

        <fieldset class="editor-section">
          <legend>{{ $t('reports.sections.measure') }}</legend>
          <div class="segmented is-block">
            <template v-for="m in REPORT_MEASURES" :key="m">
              <input
                :id="`report-measure-${m}`"
                v-model="measure"
                v-bind="measureAttrs"
                name="report-measure"
                class="segmented-input"
                type="radio"
                :value="m"
                :aria-invalid="errors.measure ? 'true' : undefined"
                :aria-describedby="errors.measure ? 'report-measure-error' : undefined"
              />
              <label :for="`report-measure-${m}`">{{ $t(`reports.measures.${m}`) }}</label>
            </template>
          </div>
          <div v-if="errors.measure" id="report-measure-error" class="invalid-feedback d-block">
            {{ errorText(errors.measure) }}
          </div>
        </fieldset>

        <fieldset class="editor-section">
          <legend>{{ $t('reports.sections.display') }}</legend>
          <div class="segmented is-block">
            <template v-for="d in REPORT_DISPLAYS" :key="d">
              <input
                :id="`report-display-${d}`"
                v-model="display"
                v-bind="displayAttrs"
                name="report-display"
                class="segmented-input"
                type="radio"
                :value="d"
                :disabled="d === 'breakdown' && measure === 'net'"
                :aria-describedby="
                  d === 'breakdown' && measure === 'net' ? 'report-display-hint' : undefined
                "
              />
              <label :for="`report-display-${d}`">{{ $t(`reports.displays.${d}`) }}</label>
            </template>
          </div>
          <div v-if="measure === 'net'" id="report-display-hint" class="form-text">
            {{ $t('reports.breakdownNetHint') }}
          </div>

          <fieldset v-if="display === 'periodic' || display === 'cumulative'" class="mt-3">
            <legend class="visually-hidden">{{ $t('reports.periodLegend') }}</legend>
            <div class="segmented">
              <template v-for="p in REPORT_PERIODS" :key="p">
                <input
                  :id="`report-period-${p}`"
                  v-model="period"
                  v-bind="periodAttrs"
                  name="report-period"
                  class="segmented-input"
                  type="radio"
                  :value="p"
                  :aria-invalid="errors.period ? 'true' : undefined"
                  :aria-describedby="errors.period ? 'report-period-error' : undefined"
                />
                <label :for="`report-period-${p}`">{{ $t(`reports.periods.${p}`) }}</label>
              </template>
            </div>
            <div v-if="errors.period" id="report-period-error" class="invalid-feedback d-block">
              {{ errorText(errors.period) }}
            </div>
          </fieldset>

          <div v-else-if="display === 'breakdown'" class="row mt-3">
            <FormField
              class="col"
              :label="$t('reports.breakdownBy')"
              for="report-breakdown-by"
              :error="errorText(errors.breakdownBy)"
            >
              <select
                id="report-breakdown-by"
                v-model="breakdownBy"
                v-bind="breakdownByAttrs"
                class="form-select"
              >
                <option v-for="b in REPORT_BREAKDOWNS" :key="b" :value="b">
                  {{ $t(`reports.breakdowns.${b}`) }}
                </option>
              </select>
            </FormField>
            <FormField
              class="col"
              :label="$t('reports.breakdownLimit')"
              for="report-breakdown-limit"
              :hint="$t('reports.breakdownLimitHint')"
              :error="errorText(errors.breakdownLimit)"
            >
              <input
                id="report-breakdown-limit"
                v-model.number="breakdownLimit"
                v-bind="breakdownLimitAttrs"
                type="number"
                :min="REPORT_BREAKDOWN_LIMIT.MIN"
                :max="REPORT_BREAKDOWN_LIMIT.MAX"
                class="form-control"
                :class="{ 'is-invalid': errors.breakdownLimit }"
              />
            </FormField>
          </div>
        </fieldset>

        <fieldset class="editor-section">
          <legend>{{ $t('reports.sections.homepage') }}</legend>
          <div class="form-check">
            <input
              id="report-homepage"
              v-model="homepage"
              v-bind="homepageAttrs"
              type="checkbox"
              class="form-check-input"
            />
            <label class="form-check-label" for="report-homepage">
              {{ $t('reports.homepage') }}
            </label>
          </div>
        </fieldset>

        <div class="editor-actions">
          <router-link :to="cancelTo" class="btn btn-outline-secondary">
            {{ $t('common.cancel') }}
          </router-link>
          <button type="submit" class="btn btn-primary" :disabled="isSubmitting">
            {{ $t('operations.submit') }}
          </button>
        </div>
      </form>

      <section
        class="panel report-editor-preview"
        aria-labelledby="report-preview-title"
        data-testid="report-preview"
      >
        <h2 id="report-preview-title" class="editor-preview-title">{{ $t('reports.preview') }}</h2>
        <p v-if="!valid" class="text-muted">{{ $t('reports.previewInvalid') }}</p>
        <p v-else-if="previewError" class="text-muted" data-testid="report-preview-error">
          {{ previewReason ?? $t('reports.previewError') }}
        </p>
        <ReportResultView
          v-if="preview"
          :result="preview"
          :breakdown-by="breakdownBy"
          :title="title"
        />
        <p v-else-if="valid && !previewError" role="status" class="text-muted">
          {{ $t('common.loading') }}
        </p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.editor-step,
.editor-pick-text {
  color: var(--text-muted);
  margin-bottom: var(--space-4);
}
.editor-pick-title {
  font-size: 20px;
  font-weight: 500;
  margin-bottom: var(--space-1);
}
.report-editor {
  display: grid;
  gap: var(--space-5);
  align-items: start;
}
@media (min-width: 860px) {
  .report-editor {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }
  /* The result stays in view while the form scrolls. */
  .report-editor-preview {
    position: sticky;
    top: var(--space-4);
  }
}
.report-editor-form,
.report-editor-preview {
  min-width: 0;
  padding: var(--space-5);
}
.editor-section {
  margin-top: var(--space-5);
}
.editor-section > legend {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  margin-bottom: var(--space-3);
}
.editor-section .segmented label {
  padding: 0 var(--space-3);
}
.editor-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-top: var(--space-5);
}
.editor-preview-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-muted);
  margin-bottom: var(--space-3);
}
</style>
