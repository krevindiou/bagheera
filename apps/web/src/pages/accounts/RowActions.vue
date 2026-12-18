<script setup lang="ts">
import { ref } from 'vue';
import AppIcon from '../../components/AppIcon.vue';
import MenuPopover from '../../components/MenuPopover.vue';

// A row's actions behind one "⋯" button named after its object, so
// destructive ones never sit as a red icon on every row; the danger one
// comes last.
defineProps<{ label: string; actions: { key: string; label: string; danger?: boolean }[] }>();
const emit = defineEmits<{ select: [key: string] }>();

const open = ref(false);

function choose(key: string) {
  open.value = false;
  emit('select', key);
}
</script>

<template>
  <MenuPopover v-model:open="open" class="row-actions" panel-class="row-actions-panel">
    <template #trigger="{ open: expanded, toggle }">
      <button
        type="button"
        class="btn btn-sm btn-icon btn-outline-secondary row-actions-trigger"
        :aria-label="$t('common.actionsFor', { name: label })"
        :title="$t('common.actionsFor', { name: label })"
        aria-haspopup="menu"
        :aria-expanded="expanded"
        @click="toggle"
      >
        <AppIcon name="more" />
      </button>
    </template>
    <div role="menu" :aria-label="$t('common.actionsFor', { name: label })">
      <button
        v-for="action in actions"
        :key="action.key"
        type="button"
        role="menuitem"
        class="row-action"
        :class="{ 'row-action-danger': action.danger }"
        @click="choose(action.key)"
      >
        {{ action.label }}
      </button>
    </div>
  </MenuPopover>
</template>

<style scoped>
.row-actions {
  position: relative;
}
.row-action {
  display: block;
  width: 100%;
  min-height: 44px;
  padding: var(--space-2) var(--space-3);
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text);
  text-align: left;
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}
.row-action:hover,
.row-action:focus-visible {
  background: var(--surface-sunk);
}
.row-action-danger {
  color: var(--danger);
}
</style>
