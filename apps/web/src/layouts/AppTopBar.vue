<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import AccountMenu from '../components/AccountMenu.vue';
import AppIcon from '../components/AppIcon.vue';
import { useCurrentPageTitle } from '../composables/useDocumentTitle';
import { useNavItems } from './useNavItems';
import { useNewOperation } from './useNewOperation';

// Desktop: brand, destinations, avatar. Below 720px the destinations move to
// AppTabBar and the page title takes their place.
const { t } = useI18n();
const items = useNavItems();
const title = useCurrentPageTitle();
const { open: newOperationOpen, activeAccounts } = useNewOperation();
// From an account's pages, the import starts on that account.
const route = useRoute();
const importTo = computed(() => {
  const accountId = route.params.accountId;
  return { name: 'import', params: typeof accountId === 'string' ? { accountId } : {} };
});
</script>

<template>
  <header class="top-bar">
    <div class="top-bar-inner">
      <!-- Named by aria-label: the wordmark is hidden on a phone. -->
      <router-link :to="{ name: 'home' }" class="brand" :aria-label="t('app.brand')">
        <span class="logo-mark" aria-hidden="true">B</span>
        <span class="brand-name">{{ t('app.brand') }}</span>
      </router-link>

      <nav class="top-nav" :aria-label="t('nav.label')">
        <!-- custom: aria-current follows `active` (Accounts stays current on
             an account's pages), not the router's exact match. -->
        <router-link
          v-for="item in items"
          :key="item.key"
          v-slot="{ href, navigate }"
          :to="item.to"
          custom
        >
          <a
            :href="href"
            class="top-nav-item"
            :class="{ active: item.active }"
            :aria-current="item.active ? 'page' : undefined"
            @click="navigate"
          >
            {{ item.label }}
          </a>
        </router-link>
      </nav>

      <!-- The page's own h1 names it for assistive tech; this repeats it for
           the eye on a phone. -->
      <span class="top-bar-title" aria-hidden="true">{{ title }}</span>

      <router-link
        v-if="activeAccounts.length > 0"
        :to="importTo"
        class="btn btn-outline-secondary import-statement"
        :aria-label="t('nav.importStatement')"
        data-testid="import-statement"
      >
        <AppIcon name="import" :size="18" />
        <span class="import-statement-label">{{ t('nav.importStatement') }}</span>
      </router-link>

      <button
        v-if="activeAccounts.length > 0"
        type="button"
        class="btn btn-primary new-operation"
        :aria-label="t('nav.newOperation')"
        data-testid="new-operation"
        @click="newOperationOpen = true"
      >
        <AppIcon name="plus" :size="18" />
        <span class="new-operation-label">{{ t('nav.newOperation') }}</span>
      </button>

      <AccountMenu class="top-bar-account" />
    </div>
  </header>
</template>

<style scoped>
.top-bar {
  position: sticky;
  top: 0;
  z-index: 1030;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
}
.top-bar-inner {
  max-width: calc(var(--width-work) + 2 * var(--content-gutter));
  margin: 0 auto;
  padding: 0 var(--content-gutter);
  height: 60px;
  display: flex;
  align-items: center;
  gap: var(--space-6);
}
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--text);
  text-decoration: none;
  flex: none;
}
.brand-name {
  font-weight: 600;
  font-size: 16px;
  letter-spacing: -0.01em;
}
.top-nav {
  display: flex;
  gap: var(--space-1);
}
.top-nav-item {
  padding: 8px 12px;
  border-radius: var(--radius-sm);
  font-size: 14px;
  font-weight: 500;
  color: var(--text-muted);
  text-decoration: none;
  white-space: nowrap;
}
.top-nav-item:hover {
  background: var(--bg);
  color: var(--text);
}
.top-nav-item.active {
  background: var(--accent-soft);
  color: var(--accent-strong);
}
.top-bar-title {
  display: none;
}
.import-statement {
  margin-left: auto;
  min-height: 40px;
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  white-space: nowrap;
}
.top-bar-account {
  margin-left: auto;
  position: relative;
}

@media (max-width: 719.98px) {
  .top-bar-inner {
    height: 56px;
    gap: var(--space-3);
  }
  .brand-name,
  .top-nav,
  .import-statement {
    display: none;
  }
  .top-bar-title {
    display: block;
    flex: 1;
    min-width: 0;
    font-weight: 600;
    font-size: 16px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}
/* Before the avatar; the tab bar's "+" takes over on a phone. */
.new-operation {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 40px;
  margin-left: auto;
  white-space: nowrap;
}
@media (min-width: 720px) {
  .import-statement + .new-operation {
    margin-left: 0;
  }
}
.new-operation + .top-bar-account {
  margin-left: 0;
}
/* Both labelled only where the bar has room for them (about 1000px in
   French); then the import, then the new operation, show their icon alone. */
@media (max-width: 1079.98px) {
  .import-statement-label {
    display: none;
  }
}
@media (max-width: 899.98px) {
  .new-operation-label {
    display: none;
  }
}
@media (max-width: 719.98px) {
  .new-operation {
    display: none;
  }
}
</style>
