<script setup lang="ts">
import { ref } from 'vue';
import { useDismissable } from '../composables/useDismissable';

// A trigger plus a floating panel that closes on Escape, an outside click or
// focus leaving it. The consumer draws the trigger (`#trigger` gets `open`
// for aria-expanded and `toggle`) and the panel's contents (default slot);
// `panelClass` adds its placement, since the account menu opens upward and
// the others downward. Attributes (the consumer's own root class) land on the
// wrapping element.
defineProps<{ panelClass?: string }>();
const open = defineModel<boolean>('open', { default: false });

const root = ref<HTMLElement | null>(null);
useDismissable(open, root);
</script>

<template>
  <div ref="root">
    <slot name="trigger" :open="open" :toggle="() => (open = !open)" />
    <div v-if="open" class="menu-panel" :class="panelClass">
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

/* Opens upward: the account menu's trigger sits at the very bottom of the
   sidebar, so a downward menu would run off-screen. */
.account-panel {
  bottom: calc(100% + 8px);
  left: 0;
  right: 0;
}
.lang-list {
  top: calc(100% + 6px);
  right: 0;
  min-width: 132px;
}
/* As wide as its trigger, so it stays on screen wherever the header wraps. */
.new-report-list {
  top: calc(100% + 6px);
  left: 0;
  right: 0;
}

/* The sidebar becomes a top bar below this width (mirrors BaseLayout.vue's
   own 820px breakpoint, where the sidebar switches from a side column to a
   top strip) — the account panel has room below it now, not above. */
@media (max-width: 820px) {
  .account-panel {
    top: calc(100% + 8px);
    bottom: auto;
  }
}
</style>
