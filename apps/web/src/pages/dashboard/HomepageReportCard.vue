<script setup lang="ts">
import ReportResultView from '../reports/ReportResultView.vue';
import type { HomepageReport } from './dashboard.types';

// A report pinned to the homepage: its title, linking to it, then the main
// figure and a small chart; a report that could not be computed says so.
// A report in several currencies spans the whole row, its currencies side
// by side, so that it is no taller than a card beside it.
defineProps<{ report: HomepageReport }>();
</script>

<template>
  <article
    class="panel p-4"
    :class="{ 'is-wide': (report.result?.currencies.length ?? 0) > 1 }"
    data-testid="homepage-report"
  >
    <h3 class="h6 mb-3">
      <router-link :to="{ name: 'reports', query: { report: report.id } }">
        {{ report.title }}
      </router-link>
    </h3>
    <ReportResultView v-if="report.result" :result="report.result" compact :title="report.title" />
    <p v-else class="text-muted mb-0">{{ $t('reports.cardError') }}</p>
  </article>
</template>

<style scoped>
.is-wide {
  grid-column: 1 / -1;
}
</style>
