<script setup lang="ts">
import { ref, watch } from 'vue';
import { useDismissable } from '../composables/useDismissable';

// A trigger plus a floating panel that closes on Escape, an outside click or
// focus leaving it. The consumer draws the trigger (`#trigger` gets `open`
// for aria-expanded and `toggle`) and the panel's contents (default slot);
// `panelClass` adds its placement, since the account menu opens upward and
// the others downward. Attributes (the consumer's own root class) land on the
// wrapping element. `fixed` pins the panel under the trigger in viewport
// coordinates, so an ancestor with `overflow: hidden` (a table card) can't
// clip it.
const props = defineProps<{ panelClass?: string; fixed?: boolean }>();
const open = defineModel<boolean>('open', { default: false });

const root = ref<HTMLElement | null>(null);
useDismissable(open, root);

const panelStyle = ref<Record<string, string>>();
// Post-flush, so the panel is in the DOM to measure; it hangs below the
// trigger, or above it when it wouldn't fit. Nothing follows a moved
// trigger, so scrolling or resizing closes it.
watch(
  open,
  (isOpen, _, onCleanup) => {
    const trigger = root.value?.querySelector('button');
    const panel = root.value?.querySelector<HTMLElement>('.menu-panel');
    if (!props.fixed || !isOpen || !trigger || !panel) return;
    const rect = trigger.getBoundingClientRect();
    const below = rect.bottom + 4;
    const fits = below + panel.offsetHeight <= window.innerHeight;
    panelStyle.value = {
      position: 'fixed',
      top: `${fits ? below : Math.max(0, rect.top - 4 - panel.offsetHeight)}px`,
      // clientWidth, not innerWidth: a fixed box's `right` stops at the scrollbar.
      right: `${document.documentElement.clientWidth - rect.right}px`,
    };
    const close = () => (open.value = false);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    onCleanup(() => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    });
  },
  { flush: 'post', immediate: true },
);
</script>

<template>
  <div ref="root">
    <slot name="trigger" :open="open" :toggle="() => (open = !open)" />
    <div v-if="open" class="menu-panel" :class="panelClass" :style="panelStyle">
      <slot />
    </div>
  </div>
</template>

<style scoped>
/* The floating panel shared by every menu; each consumer passes only its own
   placement via `panelClass` (the classes below) — kept here rather than in
   the consumers because `panelClass` is just a string they hand this one; the
   actual .menu-panel element (and so its data-v scope) belongs to this
   component, not theirs. */
.menu-panel {
  position: absolute;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  box-shadow: var(--shadow-float);
  padding: 4px;
  z-index: 5;
}

/* Hangs below the avatar at the top bar's right edge. */
.account-panel {
  top: calc(100% + 6px);
  right: 0;
  width: 240px;
}
.lang-list {
  top: calc(100% + 6px);
  right: 0;
  min-width: 132px;
}
/* A row's "⋯" menu, hanging from its trigger's right edge. */
.row-actions-panel {
  top: calc(100% + 4px);
  right: 0;
  min-width: 180px;
}
/* Hangs from its trigger's right edge, wide enough for each type's question,
   never past a phone's screen. */
.new-report-list {
  top: calc(100% + 6px);
  right: 0;
  width: min(22rem, calc(100vw - 2 * var(--space-4)));
}
</style>
