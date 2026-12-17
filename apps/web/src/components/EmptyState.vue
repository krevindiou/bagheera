<script setup lang="ts">
import AppIcon from './AppIcon.vue';
import type { IconName } from './appIcons';

// A designed empty state: a title, a line of text, and its one action in the
// default slot. Attributes (a `data-testid`) land on the root.
defineProps<{ title: string; text?: string; icon?: IconName }>();
</script>

<template>
  <section class="empty-state">
    <span v-if="icon" class="empty-icon"><AppIcon :name="icon" :size="22" /></span>
    <h2 class="empty-title">{{ title }}</h2>
    <p v-if="text" class="empty-text">{{ text }}</p>
    <div v-if="$slots.default" class="empty-action"><slot /></div>
  </section>
</template>

<style scoped>
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: var(--space-2);
  padding: var(--space-7) var(--space-5);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
}
.empty-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: var(--radius-pill);
  background: var(--accent-soft);
  color: var(--accent-strong);
  margin-bottom: var(--space-2);
}
.empty-title {
  font-size: 18px;
  font-weight: 600;
  margin: 0;
}
.empty-text {
  max-width: 44ch;
  margin: 0;
  color: var(--text-muted);
}
.empty-action {
  margin-top: var(--space-3);
}
</style>
