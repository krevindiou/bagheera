<script setup lang="ts">
import { useId } from 'vue';

// One settings card: its heading names the section, an optional line says
// what it is for, then the body and, in the footer, its one save action.
defineProps<{ title: string; description?: string }>();

const titleId = useId();
</script>

<template>
  <section class="settings-section" :aria-labelledby="titleId">
    <h2 :id="titleId" class="settings-section-title">{{ title }}</h2>
    <p v-if="description" class="settings-section-description">{{ description }}</p>
    <slot />
    <div v-if="$slots.actions" class="settings-section-actions">
      <slot name="actions" />
    </div>
  </section>
</template>

<style scoped>
.settings-section {
  padding: var(--space-5);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
}
.settings-section-title {
  margin: 0 0 var(--space-1);
  font-size: 17px;
}
.settings-section-description {
  margin: 0 0 var(--space-4);
  color: var(--text-muted);
  font-size: 15px;
}
.settings-section-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-top: var(--space-4);
  padding-top: var(--space-4);
  border-top: 1px solid var(--border);
}
</style>
