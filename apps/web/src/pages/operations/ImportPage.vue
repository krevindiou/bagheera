<script setup lang="ts">
import { IMPORT_LIMITS } from '@bagheera/reference-data';
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import AccountOptions from '../../components/AccountOptions.vue';
import AppIcon from '../../components/AppIcon.vue';
import BottomBar from '../../components/BottomBar.vue';
import PagerNav from '../../components/PagerNav.vue';
import CategorySelect from '../../components/CategorySelect.vue';
import StepIndicator from '../../components/StepIndicator.vue';
import { useSelection } from '../../composables/useSelection';
import { groupCategories } from '../../domain/referenceData';
import { useAccountContext } from '../../composables/useAccountContext';
import { usePageTitle } from '../../composables/useDocumentTitle';
import { useAccountsQuery, useBanksQuery } from '../../composables/useReferenceQueries';
import { accountLabel, fullyActiveAccounts, groupAccountsByBank } from '../../domain/accounts';
import { formatMoney } from '../../domain/money';
import { isCsvFile, type CsvMapping } from './csvMapping';
import ImportCsvMapping from './ImportCsvMapping.vue';
import ImportDropZone from './ImportDropZone.vue';
import ImportPreviewRow from './ImportPreviewRow.vue';
import ImportFigures from './ImportFigures.vue';
import ImportStatementSummary from './ImportStatementSummary.vue';
import type { PreviewRow } from './import.types';
import { willImport } from './importDraft';
import { useImportChoices } from './useImportChoices';
import { PREVIEW_PAGE_SIZE, ROW_FILTERS, useImportRows } from './useImportRows';
import { useImportSession } from './useImportSession';

const route = useRoute();
const { t } = useI18n();

const router = useRouter();
// Empty until the member chooses the account, when opened from elsewhere.
const accountId = computed(() => (route.params.accountId as string | undefined) ?? '');
const { account, isFullyActive, currency } = useAccountContext(accountId);
const { accounts } = useAccountsQuery();
const { banks } = useBanksQuery();
const choices = useImportChoices(accountId);
usePageTitle(
  computed(() =>
    account.value ? `${account.value.name} · ${t('operations.import.title')}` : null,
  ),
);

const {
  upload,
  draft,
  preview,
  uploading,
  previewing,
  fileName,
  reconcileImported,
  acceptMismatch,
  announcement,
  viewReset,
  toImportCount,
  reconcileCount,
  accountAfter,
  confirmBlocker,
  canConfirm,
  reconcilesRecorded,
  uploadFile,
  keepLabel,
  retryLabels,
  confirmImport,
  cancel,
  toggleIncluded,
  toggleReconcileRecorded,
} = useImportSession(accountId, choices);
const { filter, page, editingLine, filterCounts, filteredRows, pageRows } = useImportRows(
  draft,
  choices.rowEdits,
  viewReset,
);

// A CSV file waits for its mapping before it is uploaded; an OFX file goes
// at once. Another account starts over.
const csvFile = ref<File | null>(null);
watch(accountId, () => {
  csvFile.value = null;
});
function chooseFile(file: File) {
  // One too large is refused at once, like any other.
  csvFile.value = isCsvFile(file) && file.size <= IMPORT_LIMITS.MAX_FILE_BYTES ? file : null;
  if (!csvFile.value) void uploadFile(file);
}
async function uploadCsv(mapping: CsvMapping) {
  const file = csvFile.value;
  if (!file) return;
  const before = upload.value;
  await uploadFile(file, mapping);
  // Kept on a refusal, for the Member to change the mapping.
  if (upload.value !== before && csvFile.value === file) csvFile.value = null;
}

// Fichier until a file is read, then Vérifier; Confirmer shows what the
// import will do, and only its button writes. A new preview (a label change,
// a stale one refreshed) goes back to Vérifier.
const confirming = ref(false);
watch(preview, () => {
  confirming.value = false;
});
type Step = 'file' | 'review' | 'confirm';
const step = computed<Step>(() =>
  !preview.value ? 'file' : confirming.value ? 'confirm' : 'review',
);
const steps = computed(() =>
  (['file', 'review', 'confirm'] as const).map((key) => ({
    key,
    label: t(`operations.import.steps.${key}`),
  })),
);
const accountName = computed(() => (account.value ? accountLabel(account.value, banks.value) : ''));

// The rows picked for one category or payment method at once: those that
// will be imported, on the page shown.
const { selectedIds, toggleSelected, toggleAll, allSelectState } = useSelection();
const batchStatus = ref('');
// A new file or preview, another filter or page: other rows, a new selection.
watch([viewReset, filter, page], () => {
  selectedIds.value = new Set();
  batchStatus.value = '';
});
const selectableLines = computed(() =>
  pageRows.value.filter((row) => willImport(draft.value, row)).map((row) => String(row.line)),
);
// A row that leaves the page or stops being imported leaves the selection.
watch(selectableLines, (lines) => {
  const kept = [...selectedIds.value].filter((id) => lines.includes(id));
  if (kept.length !== selectedIds.value.size) selectedIds.value = new Set(kept);
});
const selectedRows = computed(() =>
  pageRows.value.filter((row) => selectedIds.value.has(String(row.line))),
);
// The categories of the entry types selected: an income category is never
// offered for expenses alone.
const selectedTypes = computed(() => new Set(selectedRows.value.map((row) => row.type)));
const batchCategoryGroups = computed(() =>
  groupCategories(choices.allCategories().filter((c) => selectedTypes.value.has(c.type))),
);
const batchCategory = ref<string | undefined>('');
const batchMethod = ref('');
// Applied by its button only: a closed select changes on each arrow key.
function applyBatch() {
  const rows = selectedRows.value;
  const results = [
    batchCategory.value ? choices.applyCategory(rows, batchCategory.value) : null,
    batchMethod.value ? choices.applyMethod(rows, batchMethod.value) : null,
  ].filter((result) => result !== null);
  if (results.length === 0) return;
  const applied = Math.max(...results.map((result) => result.applied));
  const skipped = Math.max(...results.map((result) => result.skipped));
  batchStatus.value =
    skipped > 0
      ? t('operations.import.batch.status', { applied, skipped }, applied)
      : t('operations.import.batch.statusAll', { applied }, applied);
  batchCategory.value = '';
  batchMethod.value = '';
}

// Continue and Back go with the step they belong to: the focus moves to
// what the new step is about.
const summaryHeading = ref<HTMLElement | null>(null);
const nextButton = ref<HTMLButtonElement | null>(null);
watch(step, async (now, before) => {
  await nextTick();
  if (now === 'confirm') summaryHeading.value?.focus();
  else if (now === 'review' && before === 'confirm') nextButton.value?.focus();
});

function keepEdit(row: PreviewRow, change: { thirdParty: string; remember: boolean }) {
  keepLabel(row, change);
  editingLine.value = null;
}

// The accounts an import can go to; once a file is in, it stays on its
// account until cancelled.
const importableAccounts = computed(() => fullyActiveAccounts(accounts.value, banks.value));
const accountGroups = computed(() =>
  groupAccountsByBank(importableAccounts.value, banks.value).map(({ bank, accounts }) => ({
    label: bank,
    options: accounts.map((a) => ({ value: a.id, label: accountLabel(a, banks.value) })),
  })),
);
function chooseAccount(id: string) {
  // The empty option is a disabled placeholder: an id always comes.
  void router.replace({ name: 'import', params: { accountId: id } });
}

const otherAccountName = computed(() => {
  const id = preview.value?.statement.otherAccountId;
  const other = id ? accounts.value.find((a) => a.id === id) : undefined;
  return other ? accountLabel(other, banks.value) : null;
});
</script>

<template>
  <div class="import-page">
    <div class="visually-hidden" role="status" aria-live="polite" data-testid="import-announce">
      {{ announcement }}
    </div>

    <router-link
      :to="accountId ? { name: 'operations', params: { accountId } } : { name: 'operations-home' }"
      class="back-link"
    >
      <AppIcon name="arrowLeft" :size="12" />
      {{ $t('operations.title') }}
    </router-link>

    <div class="d-flex flex-wrap align-items-baseline justify-content-between gap-2">
      <h1 class="mb-1" style="font-size: 24px">{{ $t('operations.import.title') }}</h1>
      <router-link
        :to="{ name: 'settings-label-corrections' }"
        class="small"
        data-testid="import-corrections-link"
      >
        {{ $t('operations.import.preview.manageCorrections') }}
      </router-link>
    </div>
    <StepIndicator
      :steps="steps"
      :current="step"
      :label="$t('operations.import.steps.label')"
      data-testid="import-steps"
    />
    <p v-if="!upload" class="mb-3" data-testid="import-intro">
      {{ $t('operations.import.intro') }} {{ $t('operations.import.notSaved') }}
    </p>

    <div v-if="account && !isFullyActive" class="alert alert-warning" data-testid="import-inactive">
      {{ $t('errors.account_not_active') }}
    </div>

    <template v-else>
      <section v-show="step !== 'confirm'" class="mb-4">
        <div class="import-account mb-3">
          <label for="import-account" class="form-label">
            {{ $t('operations.import.accountLabel') }}
          </label>
          <select
            id="import-account"
            class="form-select"
            :value="importableAccounts.some((a) => a.id === accountId) ? accountId : ''"
            :disabled="!!upload || uploading"
            @change="chooseAccount(($event.target as HTMLSelectElement).value)"
          >
            <option value="" disabled>{{ $t('operations.import.chooseAccount') }}</option>
            <AccountOptions :groups="accountGroups" />
          </select>
        </div>
        <ImportDropZone
          :disabled="uploading || !accountId"
          :file-name="fileName"
          @file="chooseFile"
        />
        <ImportCsvMapping
          v-if="csvFile && accountId"
          class="mt-3"
          :file="csvFile"
          :account-id="accountId"
          :disabled="uploading"
          @submit="uploadCsv"
          @cancel="csvFile = null"
        />
        <p v-if="uploading" role="status" class="text-muted mt-2">
          {{ $t('operations.import.uploading') }}
        </p>
      </section>

      <template v-if="upload">
        <section
          v-if="preview && step === 'confirm'"
          class="import-summary"
          data-testid="import-summary"
        >
          <h2 ref="summaryHeading" class="h5" tabindex="-1">
            {{ $t('operations.import.summary.title') }}
          </h2>
          <ul>
            <li>{{ $t('operations.import.summary.into', { account: accountName }) }}</li>
            <li v-if="toImportCount > 0">
              {{
                $t('operations.import.summary.toImport', { count: toImportCount }, toImportCount)
              }}
            </li>
            <li v-if="reconcileCount > 0">
              {{
                $t(
                  'operations.import.summary.toReconcile',
                  { count: reconcileCount },
                  reconcileCount,
                )
              }}
            </li>
            <li v-if="accountAfter">
              {{
                $t('operations.import.summary.balanceAfter', {
                  amount: formatMoney(accountAfter.balance, currency),
                })
              }}
            </li>
          </ul>
        </section>
        <section v-else-if="preview" data-testid="import-preview-section">
          <ImportFigures
            v-if="accountAfter"
            :statement="preview.statement"
            :currency="currency"
            :account-name="accountName"
            :row-count="preview.rows.length"
            :current="preview.account"
            :projected="accountAfter"
          />
          <ImportStatementSummary
            v-model:accepted="acceptMismatch"
            :statement="preview.statement"
            :other-account-name="otherAccountName"
          />

          <div class="mb-3" data-testid="import-options">
            <label class="d-flex align-items-center gap-2 mb-1">
              <input v-model="reconcileImported" type="checkbox" data-testid="import-reconcile" />
              {{ $t('operations.import.reconcileImported') }}
            </label>
            <p
              v-if="reconcileCount > 0"
              class="text-muted small mb-0"
              data-testid="import-reconcile-recorded-count"
            >
              {{
                $t(
                  'operations.import.reconcileRecordedNote',
                  { count: reconcileCount },
                  reconcileCount,
                )
              }}
            </p>
          </div>

          <div
            class="d-flex flex-wrap gap-2 mb-3"
            role="group"
            :aria-label="$t('operations.import.preview.filters')"
            data-testid="import-filters"
          >
            <button
              v-for="option in ROW_FILTERS"
              :key="option"
              type="button"
              class="filter-pill"
              :class="{ 'is-active': filter === option }"
              :aria-pressed="filter === option"
              :data-testid="`import-filter-${option}`"
              @click="filter = option"
            >
              {{ $t(`operations.import.preview.filter.${option}`) }}
              <span class="filter-pill-count">{{ filterCounts[option] }}</span>
            </button>
          </div>

          <div
            v-if="choices.labelChangesPending.value && !previewing"
            class="alert alert-warning d-flex flex-wrap align-items-center gap-3"
            role="alert"
            data-testid="import-pending-labels"
          >
            <span>
              {{
                $t(
                  'operations.import.preview.applyFailed',
                  { count: choices.labelEditCount.value },
                  choices.labelEditCount.value,
                )
              }}
            </span>
            <button
              type="button"
              class="btn btn-sm btn-primary"
              data-testid="import-apply-labels"
              @click="retryLabels"
            >
              {{ $t('operations.import.preview.retry') }}
            </button>
          </div>

          <p v-if="filteredRows.length === 0" class="text-muted">
            {{ $t('operations.import.preview.noRows') }}
          </p>
          <div v-else class="import-rows-box position-relative">
            <div v-if="previewing" class="import-busy" aria-hidden="true" data-testid="import-busy">
              <span class="spinner-border spinner-border-sm" />
              {{ $t('operations.import.preview.busy') }}
            </div>
            <div class="import-batch-head">
              <label v-if="selectableLines.length > 0" class="import-select-all">
                <input
                  type="checkbox"
                  class="form-check-input"
                  data-testid="import-select-all"
                  :checked="allSelectState(selectableLines).checked"
                  :indeterminate="allSelectState(selectableLines).indeterminate"
                  @change="toggleAll(selectableLines)"
                />
                {{ $t('operations.import.batch.selectAll') }}
              </label>
              <div
                v-if="selectedIds.size > 0"
                class="import-batch"
                role="group"
                :aria-label="$t('operations.import.batch.label')"
                data-testid="import-batch"
              >
                <span class="import-batch-count">
                  {{
                    $t(
                      'operations.import.batch.selected',
                      { count: selectedRows.length },
                      selectedRows.length,
                    )
                  }}
                </span>
                <CategorySelect
                  id="import-batch-category"
                  v-model="batchCategory"
                  class="form-select-sm"
                  :groups="batchCategoryGroups"
                  :all-categories="choices.allCategories()"
                  :empty-label="$t('operations.import.batch.categoryPlaceholder')"
                  :aria-label="$t('operations.import.batch.category')"
                />
                <select
                  id="import-batch-method"
                  v-model="batchMethod"
                  class="form-select form-select-sm"
                  :aria-label="$t('operations.import.batch.method')"
                >
                  <option value="">{{ $t('operations.import.batch.methodPlaceholder') }}</option>
                  <optgroup v-if="selectedTypes.has('debit')" :label="$t('operations.expense')">
                    <option v-for="m in choices.plainMethods.value.debit" :key="m.id" :value="m.id">
                      {{ choices.methodName(m.id) }}
                    </option>
                  </optgroup>
                  <optgroup v-if="selectedTypes.has('credit')" :label="$t('operations.income')">
                    <option
                      v-for="m in choices.plainMethods.value.credit"
                      :key="m.id"
                      :value="m.id"
                    >
                      {{ choices.methodName(m.id) }}
                    </option>
                  </optgroup>
                </select>
                <button
                  type="button"
                  class="btn btn-sm btn-outline-secondary"
                  data-testid="import-batch-apply"
                  :disabled="!batchCategory && !batchMethod"
                  @click="applyBatch"
                >
                  {{ $t('operations.import.batch.apply') }}
                </button>
              </div>
              <p
                v-if="batchStatus && selectedIds.size > 0"
                role="status"
                class="import-batch-status"
                data-testid="import-batch-status"
              >
                {{ batchStatus }}
              </p>
            </div>
            <ul
              class="import-rows"
              :class="{ 'import-rows--busy': previewing }"
              :aria-busy="previewing"
              :aria-label="$t('operations.import.preview.rows')"
              data-testid="import-rows"
            >
              <ImportPreviewRow
                v-for="row in pageRows"
                :key="row.line"
                :row="row"
                :currency="currency"
                :choices="choices"
                :included="draft.included.has(row.line)"
                :will-import="willImport(draft, row)"
                :reconciles="reconcilesRecorded(row.line)"
                :editing="editingLine === row.line"
                :selectable="willImport(draft, row)"
                :selected="selectedIds.has(String(row.line))"
                @toggle-select="toggleSelected(String($event))"
                @toggle-included="toggleIncluded"
                @toggle-reconcile="toggleReconcileRecorded"
                @start-edit="editingLine = $event"
                @keep="keepEdit(row, $event)"
                @cancel="editingLine = null"
              />
            </ul>
          </div>
          <PagerNav
            :page="page"
            :total="filteredRows.length"
            :page-size="PREVIEW_PAGE_SIZE"
            :count-label="$t('operations.import.preview.rowCount', filteredRows.length)"
            @update:page="page = $event"
          />
        </section>
      </template>
    </template>

    <BottomBar v-if="preview" data-testid="import-actions">
      <p
        v-if="step === 'review' && confirmBlocker === 'nothing'"
        class="text-muted mb-0"
        data-testid="import-nothing"
      >
        {{ $t('operations.import.nothingToImport') }}
      </p>
      <p v-else class="text-muted small mb-0" data-testid="import-not-saved">
        {{ $t('operations.import.notSaved') }}
      </p>
      <div v-if="step === 'review'" class="d-flex flex-wrap gap-2 ms-auto">
        <button
          ref="nextButton"
          type="button"
          class="btn btn-primary"
          :disabled="!canConfirm"
          data-testid="import-next"
          @click="confirming = true"
        >
          {{ $t('operations.import.next') }}
        </button>
        <button
          type="button"
          class="btn btn-outline-secondary d-inline-flex align-items-center gap-2"
          data-testid="import-cancel"
          @click="cancel"
        >
          <AppIcon name="close" :size="16" />
          {{ $t('common.cancel') }}
        </button>
      </div>
      <div v-else class="d-flex flex-wrap gap-2 ms-auto">
        <button
          type="button"
          class="btn btn-primary d-inline-flex align-items-center gap-2"
          :disabled="!canConfirm"
          data-testid="import-confirm"
          @click="confirmImport"
        >
          <AppIcon :name="toImportCount === 0 ? 'check' : 'import'" :size="16" />
          {{
            toImportCount === 0 && reconcileCount > 0
              ? $t('operations.import.confirmReconcile', { count: reconcileCount }, reconcileCount)
              : $t('operations.import.confirm', { count: toImportCount }, toImportCount)
          }}
        </button>
        <button
          type="button"
          class="btn btn-outline-secondary"
          data-testid="import-back"
          @click="confirming = false"
        >
          {{ $t('operations.import.back') }}
        </button>
      </div>
    </BottomBar>
  </div>
</template>

<style scoped>
/* The bar is fixed, so keep the end of the page clear of it. */
.import-page {
  padding-bottom: var(--bottom-bar-height, 0px);
}

.filter-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 36px;
  padding: 0 var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  background: var(--surface);
  color: var(--text);
  font-size: 14px;
  font-weight: 500;
}
.filter-pill:hover {
  border-color: var(--border-strong);
}
.filter-pill.is-active {
  background: var(--text);
  border-color: var(--text);
  color: var(--surface);
}
.filter-pill-count {
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: var(--text-muted);
}
.filter-pill.is-active .filter-pill-count {
  color: inherit;
}

.import-batch-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-4);
  margin-bottom: var(--space-3);
}
.import-select-all {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 36px;
  font-size: 14px;
}
.import-batch {
  position: sticky;
  top: 72px;
  z-index: 3;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  background: var(--accent-soft);
  border-radius: var(--radius-lg);
}
.import-batch-count {
  font-size: 14px;
  font-weight: 600;
  color: var(--accent-strong);
}
/* :deep: CategorySelect renders two roots (field and list), so its field
   never carries this component's scope attribute. */
.import-batch :deep(.form-select) {
  flex: 1 1 12rem;
  width: auto;
  max-width: 18rem;
}
@media (max-width: 719.98px) {
  .import-batch :deep(.form-select) {
    max-width: none;
  }
}
.import-batch-status {
  width: 100%;
  margin: 0;
  font-size: 13px;
  color: var(--text-muted);
}

.import-summary ul {
  margin: 0 0 var(--space-5);
  padding-left: 1.25rem;
  font-size: 15px;
  line-height: 1.7;
}

.import-account {
  max-width: 420px;
}

.import-busy {
  position: absolute;
  top: 0.5rem;
  left: 50%;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.25rem 0.75rem;
  transform: translateX(-50%);
  background: var(--ui-body-bg);
  border: 1px solid var(--ui-border-color);
  border-radius: 1rem;
  box-shadow: var(--ui-box-shadow-sm);
}

.import-rows--busy {
  opacity: 0.5;
  pointer-events: none;
}

.import-rows-box {
  container: import-rows-box / inline-size;
}

.import-rows {
  margin: 0;
  padding: 0;
  list-style: none;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
}

/* Narrower than the list's columns, each row is its own card (see
   ImportPreviewRow): the box around them goes. */
@container import-rows-box (max-width: 60rem) {
  .import-rows {
    background: none;
    border: 0;
  }
}
</style>
