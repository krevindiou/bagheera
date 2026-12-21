<script setup lang="ts">
// A chart's figures as a table, folded under "View data": for screen
// readers and for exact amounts. With `selectable`, each row's label is a
// button that picks it, as clicking its bar does. `name` (the currency)
// tells one currency's table from another's.
defineProps<{ rows: { label: string; value: string }[]; name?: string; selectable?: boolean }>();
const emit = defineEmits<{ select: [index: number] }>();
</script>

<template>
  <details class="chart-data" data-testid="chart-data-table">
    <summary>{{ name ? `${$t('reports.viewData')} (${name})` : $t('reports.viewData') }}</summary>
    <table class="table table-sm mb-0">
      <tbody>
        <tr v-for="(row, index) in rows" :key="index">
          <th scope="row">
            <button
              v-if="selectable"
              type="button"
              class="btn btn-link p-0"
              @click="emit('select', index)"
            >
              {{ row.label }}
            </button>
            <template v-else>{{ row.label }}</template>
          </th>
          <td>{{ row.value }}</td>
        </tr>
      </tbody>
    </table>
  </details>
</template>

<style scoped>
.chart-data {
  margin-top: 8px;
  font-size: 13px;
}
.chart-data summary {
  color: var(--text-muted);
  cursor: pointer;
}
.chart-data th {
  font-weight: 400;
}
.chart-data td {
  text-align: end;
  font-variant-numeric: tabular-nums;
}
</style>
