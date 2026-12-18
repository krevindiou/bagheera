<script setup lang="ts" generic="K extends string">
import { computed } from 'vue';

// A flow's steps in order: the current one marked for assistive tech, the
// ones before it shown as done.
const props = defineProps<{
  steps: { key: K; label: string }[];
  current: K;
  label: string;
}>();
const currentIndex = computed(() => props.steps.findIndex((s) => s.key === props.current));
</script>

<template>
  <ol class="steps" :aria-label="label">
    <li
      v-for="(step, index) in steps"
      :key="step.key"
      class="step"
      :class="{ 'is-done': index < currentIndex, 'is-current': index === currentIndex }"
      :aria-current="index === currentIndex ? 'step' : undefined"
    >
      <span class="step-number" aria-hidden="true">{{ index + 1 }}</span>
      {{ step.label }}
    </li>
  </ol>
</template>

<style scoped>
.steps {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-5);
  margin: 0 0 var(--space-5);
  padding: 0;
  list-style: none;
}
.step {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: 14px;
  color: var(--text-muted);
}
.step-number {
  display: inline-grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-strong);
  font-size: 13px;
  font-weight: 600;
}
.step.is-current {
  color: var(--text);
  font-weight: 600;
}
.step.is-current .step-number {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--on-accent);
}
.step.is-done .step-number {
  background: var(--accent-soft);
  border-color: var(--accent-soft);
  color: var(--accent-strong);
}
</style>
