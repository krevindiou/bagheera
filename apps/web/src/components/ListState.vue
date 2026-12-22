<script setup lang="ts">
import EmptyState from './EmptyState.vue';
import LoadError from './LoadError.vue';
import type { IconName } from './appIcons';

// The four-way branch every list page opens with: the load-error alert,
// else — while the first page load is still in flight — a loading line,
// else a muted "nothing here" line — or, given an `empty-icon`, the designed
// EmptyState card (its action in the `empty-action` slot) — else the content.
// `error-testid` goes on the alert so each page keeps its own test id.
defineProps<{
  error: boolean;
  loading?: boolean;
  empty: boolean;
  emptyText: string;
  emptyIcon?: IconName;
  errorTestid?: string;
}>();
</script>

<template>
  <LoadError v-if="error" :data-testid="errorTestid" />
  <p v-else-if="loading" role="status" class="text-muted">{{ $t('common.loading') }}</p>
  <EmptyState v-else-if="empty && emptyIcon" :icon="emptyIcon" :title="emptyText">
    <template v-if="$slots['empty-action']" #default><slot name="empty-action" /></template>
  </EmptyState>
  <p v-else-if="empty" class="text-muted">{{ emptyText }}</p>
  <slot v-else />
</template>
