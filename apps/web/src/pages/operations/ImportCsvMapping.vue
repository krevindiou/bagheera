<script setup lang="ts">
import { CSV_DATE_FORMATS, CSV_DECIMAL_MARKS, CSV_DELIMITERS } from '@bagheera/reference-data';
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  SAMPLE_BYTES,
  decodeSample,
  defaultMapping,
  sampleRecords,
  storedMapping,
  storeMapping,
  type CsvMapping,
} from './csvMapping';

// A CSV file names no columns the API knows: the Member says which hold the
// date, the label and the amount, from a few rows of the file, before it is
// uploaded. The mapping is remembered for the account.
const props = defineProps<{ file: File; accountId: string; disabled: boolean }>();
const emit = defineEmits<{ submit: [mapping: CsvMapping]; cancel: [] }>();
const { t } = useI18n();

const SAMPLE_ROWS = 3;
const DELIMITER_KEYS = { ',': 'comma', ';': 'semicolon', '\t': 'tab' } as const;
const DATE_FORMAT_KEYS = {
  'YYYY-MM-DD': 'iso',
  'DD/MM/YYYY': 'dayFirst',
  'MM/DD/YYYY': 'monthFirst',
} as const;
const DECIMAL_MARK_KEYS = { '.': 'point', ',': 'comma' } as const;
const FIELDS = ['dateColumn', 'labelColumn', 'amountColumn'] as const;

const text = ref<string | null>(null);
const mapping = ref<CsvMapping | null>(null);

watch(
  () => props.file,
  async (file) => {
    text.value = null;
    mapping.value = null;
    let read = '';
    try {
      read = decodeSample(new Uint8Array(await file.slice(0, SAMPLE_BYTES).arrayBuffer()));
    } catch {
      // Unreadable here: the Member still maps it by hand, the API judges it.
    }
    if (file !== props.file) return;
    text.value = read;
    const guess = defaultMapping(read);
    const stored = storedMapping(props.accountId);
    // The account's last mapping, while the file still has its columns.
    const width = Math.max(
      0,
      ...sampleRecords(read, stored?.delimiter ?? ',', 1).map((r) => r.length),
    );
    mapping.value =
      stored && Math.max(stored.dateColumn, stored.labelColumn, stored.amountColumn) < width
        ? stored
        : guess;
  },
  { immediate: true },
);

const records = computed(() =>
  text.value !== null && mapping.value
    ? sampleRecords(text.value, mapping.value.delimiter, SAMPLE_ROWS + 1)
    : [],
);
const columnCount = computed(() => Math.max(0, ...records.value.map((r) => r.length)));
const columns = computed(() =>
  Array.from({ length: columnCount.value }, (_, index) => {
    const name = mapping.value?.hasHeader ? records.value[0]?.[index]?.trim() : '';
    return { index, label: name || t('operations.import.csv.column', { n: index + 1 }) };
  }),
);
const sample = computed(() => {
  const m = mapping.value;
  if (!m) return [];
  return records.value
    .slice(m.hasHeader ? 1 : 0)
    .slice(0, SAMPLE_ROWS)
    .map((r) => FIELDS.map((field) => r[m[field]]?.trim() ?? ''));
});
const fits = computed(
  () =>
    mapping.value !== null && FIELDS.every((field) => mapping.value![field] < columnCount.value),
);

function submit() {
  if (!mapping.value || !fits.value) return;
  storeMapping(props.accountId, mapping.value);
  emit('submit', { ...mapping.value });
}
</script>

<template>
  <form class="import-csv" data-testid="import-csv" @submit.prevent="submit">
    <h2 class="h5">{{ $t('operations.import.csv.title') }}</h2>
    <p class="text-muted small">
      {{ $t('operations.import.csv.intro', { name: file.name }) }}
    </p>
    <p v-if="!mapping" role="status" class="text-muted">
      {{ $t('operations.import.uploading') }}
    </p>
    <template v-else>
      <div class="import-csv-grid mb-3">
        <div v-for="field in FIELDS" :key="field">
          <label :for="`import-csv-${field}`" class="form-label">
            {{ $t(`operations.import.csv.${field}`) }}
          </label>
          <select
            :id="`import-csv-${field}`"
            v-model.number="mapping[field]"
            class="form-select"
            :data-testid="`import-csv-${field}`"
          >
            <option v-for="c in columns" :key="c.index" :value="c.index">{{ c.label }}</option>
          </select>
        </div>
        <div>
          <label for="import-csv-delimiter" class="form-label">
            {{ $t('operations.import.csv.delimiter') }}
          </label>
          <select
            id="import-csv-delimiter"
            v-model="mapping.delimiter"
            class="form-select"
            data-testid="import-csv-delimiter"
          >
            <option v-for="d in CSV_DELIMITERS" :key="d" :value="d">
              {{ $t(`operations.import.csv.delimiters.${DELIMITER_KEYS[d]}`) }}
            </option>
          </select>
        </div>
        <div>
          <label for="import-csv-dateFormat" class="form-label">
            {{ $t('operations.import.csv.dateFormat') }}
          </label>
          <select
            id="import-csv-dateFormat"
            v-model="mapping.dateFormat"
            class="form-select"
            data-testid="import-csv-dateFormat"
          >
            <option v-for="f in CSV_DATE_FORMATS" :key="f" :value="f">
              {{ $t(`operations.import.csv.dateFormats.${DATE_FORMAT_KEYS[f]}`) }}
            </option>
          </select>
        </div>
        <div>
          <label for="import-csv-decimalMark" class="form-label">
            {{ $t('operations.import.csv.decimalMark') }}
          </label>
          <select
            id="import-csv-decimalMark"
            v-model="mapping.decimalMark"
            class="form-select"
            data-testid="import-csv-decimalMark"
          >
            <option v-for="m in CSV_DECIMAL_MARKS" :key="m" :value="m">
              {{ $t(`operations.import.csv.decimalMarks.${DECIMAL_MARK_KEYS[m]}`) }}
            </option>
          </select>
        </div>
      </div>
      <label class="d-flex align-items-center gap-2 mb-3">
        <input
          v-model="mapping.hasHeader"
          type="checkbox"
          class="form-check-input"
          data-testid="import-csv-hasHeader"
        />
        {{ $t('operations.import.csv.hasHeader') }}
      </label>

      <table v-if="sample.length > 0" class="table table-sm mb-3" data-testid="import-csv-sample">
        <caption class="caption-top">
          {{ $t('operations.import.csv.sample') }}
        </caption>
        <thead>
          <tr>
            <th v-for="field in FIELDS" :key="field" scope="col">
              {{ $t(`operations.import.csv.${field}`) }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, index) in sample" :key="index">
            <td v-for="(cell, at) in row" :key="at" class="text-break">{{ cell }}</td>
          </tr>
        </tbody>
      </table>
      <p v-else class="text-muted" data-testid="import-csv-empty">
        {{ $t('operations.import.csv.noRows') }}
      </p>
      <p v-if="!fits && columnCount > 0" class="text-danger small" role="alert">
        {{ $t('operations.import.csv.notFitting') }}
      </p>

      <div class="d-flex flex-wrap gap-2">
        <button
          type="submit"
          class="btn btn-primary"
          :disabled="disabled || !fits"
          data-testid="import-csv-submit"
        >
          {{ $t('operations.import.csv.submit') }}
        </button>
        <button
          type="button"
          class="btn btn-outline-secondary"
          :disabled="disabled"
          data-testid="import-csv-cancel"
          @click="emit('cancel')"
        >
          {{ $t('common.cancel') }}
        </button>
      </div>
    </template>
  </form>
</template>

<style scoped>
.import-csv-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
  gap: var(--space-3);
}
</style>
