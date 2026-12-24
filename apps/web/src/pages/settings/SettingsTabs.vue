<script setup lang="ts">
import { useRoute } from 'vue-router';

// The "Settings" title and tab bar each settings page renders on top.
const route = useRoute();

const tabs = [
  { name: 'settings-profile', label: 'settings.profile.title' },
  { name: 'settings-passkeys', label: 'settings.passkeys.title' },
  { name: 'settings-sessions', label: 'settings.sessions.title' },
  { name: 'settings-label-corrections', label: 'settings.labelCorrections.title' },
  { name: 'settings-data', label: 'settings.data.title' },
] as const;
</script>

<template>
  <h1 class="mb-4">{{ $t('nav.settings') }}</h1>
  <nav class="tab-bar">
    <router-link
      v-for="tab in tabs"
      :key="tab.name"
      :to="{ name: tab.name }"
      class="tab-item"
      :class="{ active: route.name === tab.name }"
    >
      {{ $t(tab.label) }}
    </router-link>
  </nav>
</template>

<style scoped>
.tab-bar {
  display: flex;
  gap: 22px;
  border-bottom: 1px solid var(--border);
  margin-bottom: 26px;
}
.tab-item {
  padding-bottom: 12px;
  font-size: 14.5px;
  font-weight: 600;
  color: var(--text-muted);
  border-bottom: 2px solid transparent;
  text-decoration: none;
}
.tab-item:hover {
  color: var(--text);
}
.tab-item.active {
  color: var(--text);
  border-bottom-color: var(--accent);
}
</style>
