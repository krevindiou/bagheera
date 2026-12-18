<script setup lang="ts">
import { ref, useTemplateRef } from 'vue';
import IconButton from '../../components/IconButton.vue';
import MenuPopover from '../../components/MenuPopover.vue';

// A row's actions behind one "⋯" button named after its object, so
// destructive ones never sit as a red icon on every row; the danger one
// comes last.
defineProps<{ label: string; actions: { key: string; label: string; danger?: boolean }[] }>();
const emit = defineEmits<{ select: [key: string] }>();

const open = ref(false);
const trigger = useTemplateRef<InstanceType<typeof IconButton>>('trigger');

// The chosen item leaves the page with the menu: the button takes focus
// first, so the confirm or dialog the action opens hands it back there.
function choose(key: string) {
  (trigger.value?.$el as HTMLElement | undefined)?.focus();
  open.value = false;
  emit('select', key);
}
</script>

<template>
  <MenuPopover v-model:open="open" class="row-actions" panel-class="row-actions-panel">
    <template #trigger="{ open: expanded, toggle }">
      <IconButton
        ref="trigger"
        icon="more"
        :label="$t('common.actionsFor', { name: label })"
        :aria-expanded="expanded"
        @click="toggle"
      />
    </template>
    <div>
      <button
        v-for="action in actions"
        :key="action.key"
        type="button"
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
