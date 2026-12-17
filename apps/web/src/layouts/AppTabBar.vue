<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import AppIcon from '../components/AppIcon.vue';
import { useNavItems } from './useNavItems';
import { useNewOperation } from './useNewOperation';

// The destinations on a phone (below 720px), pinned to the bottom edge.
const { t } = useI18n();
const items = useNavItems();
const { open: newOperationOpen, activeAccounts } = useNewOperation();
// The "+" sits in the middle of the destinations.
const middle = computed(() => Math.ceil(items.value.length / 2));
</script>

<template>
  <nav class="tab-bar" :aria-label="t('nav.label')">
    <template v-for="(item, index) in items" :key="item.key">
      <button
        v-if="index === middle && activeAccounts.length > 0"
        type="button"
        class="tab-bar-new"
        :aria-label="t('nav.newOperation')"
        data-testid="tab-new-operation"
        @click="newOperationOpen = true"
      >
        <AppIcon name="plus" :size="24" />
      </button>
      <router-link v-slot="{ href, navigate }" :to="item.to" custom>
        <a
          :href="href"
          class="tab-bar-item"
          :class="{ active: item.active }"
          :aria-current="item.active ? 'page' : undefined"
          @click="navigate"
        >
          <AppIcon :name="item.icon" :size="22" />
          <span class="tab-bar-label">{{ item.label }}</span>
        </a>
      </router-link>
    </template>
  </nav>
</template>

<style scoped>
.tab-bar {
  display: none;
}

@media (max-width: 719.98px) {
  .tab-bar {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 1030;
    display: flex;
    height: var(--tab-bar-height);
    padding-bottom: env(safe-area-inset-bottom, 0px);
    background: var(--surface);
    border-top: 1px solid var(--border);
  }
  .tab-bar-item {
    flex: 1;
    min-width: 0;
    min-height: 44px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    color: var(--text-muted);
    text-decoration: none;
    font-size: 11.5px;
    font-weight: 500;
  }
  .tab-bar-item.active {
    color: var(--accent);
  }
  .tab-bar-label {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}
.tab-bar-new {
  flex: 0 0 48px;
  align-self: center;
  margin: 0 var(--space-2);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  color: var(--on-accent);
  background: var(--accent);
  border: none;
  border-radius: var(--radius-pill);
  box-shadow: 0 4px 12px -4px rgba(28, 25, 23, 0.3);
  cursor: pointer;
}
</style>
