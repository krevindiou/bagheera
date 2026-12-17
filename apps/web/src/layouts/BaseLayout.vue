<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import AccountMenu from '../components/AccountMenu.vue';
import ConfirmModal from '../components/ConfirmModal.vue';
import ToastContainer from '../components/ToastContainer.vue';
import { useSessionStore } from '../stores/session.store';

const session = useSessionStore();
const route = useRoute();
const { t } = useI18n();

const isAuthenticated = computed(() => session.isAuthenticated);

const mainContent = ref<HTMLElement | null>(null);

// Plain <a href="#...">, not <router-link>: history mode wouldn't intercept
// it, but a hash jump doesn't reliably move focus across browsers — so do it
// ourselves and keep the URL untouched.
function focusMainContent(event: MouseEvent): void {
  event.preventDefault();
  mainContent.value?.focus();
}

// Operations and schedulers are reached through Accounts, so they light up
// "Accounts"; every settings route lights up "Settings".
const navItems = computed(() => [
  { label: t('nav.home'), to: { name: 'home' }, active: route.name === 'home' },
  {
    label: t('nav.accounts'),
    to: { name: 'accounts' },
    active: ['accounts', 'operations', 'schedulers'].includes(String(route.name)),
  },
  { label: t('nav.reports'), to: { name: 'reports' }, active: route.name === 'reports' },
  {
    label: t('nav.settings'),
    to: { name: 'settings-profile' },
    active: String(route.name).startsWith('settings'),
  },
]);
</script>

<template>
  <div v-if="isAuthenticated" class="app-shell">
    <a href="#main-content" class="skip-link visually-hidden-focusable" @click="focusMainContent">
      {{ $t('app.skipToContent') }}
    </a>
    <aside class="sidebar">
      <router-link :to="{ name: 'home' }" class="side-brand">
        <span class="logo-mark">B</span>
        <span class="side-brand-name">{{ $t('app.brand') }}</span>
      </router-link>

      <nav class="side-nav">
        <router-link
          v-for="item in navItems"
          :key="item.label"
          :to="item.to"
          class="side-nav-item"
          :class="{ active: item.active }"
        >
          <span class="dot" :class="{ 'dot-active': item.active }"></span>
          {{ item.label }}
        </router-link>
      </nav>

      <div class="side-foot">
        <AccountMenu />
      </div>
    </aside>

    <main id="main-content" ref="mainContent" tabindex="-1" class="main">
      <div class="main-inner" :class="{ 'main-inner--wide': route.meta.wide }">
        <router-view />
      </div>
    </main>
  </div>

  <router-view v-else />

  <!-- Mounted once, signed in or out: they render useConfirm/useToast's
       shared state. -->
  <ConfirmModal />
  <ToastContainer />
</template>

<style scoped>
.app-shell {
  /* Also read by fixed overlays inside pages (BatchBar), which can't sit in
     the flex flow but must line up with the sidebar and content column. */
  --sidebar-width: 232px;
  --content-max: 1080px;
  --content-gutter: 56px;
  display: flex;
  min-height: 100vh;
  position: relative;
  background: var(--bg);
}
.skip-link {
  position: fixed;
  top: 12px;
  left: 12px;
  z-index: 10;
  padding: 8px 14px;
  border-radius: 6px;
  background: var(--accent);
  color: var(--on-accent);
  text-decoration: none;
}
.sidebar {
  width: var(--sidebar-width);
  flex: none;
  background: var(--surface);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  padding: 28px 20px;
  /* Sticky pins it, logout included, to the viewport. */
  position: sticky;
  top: 0;
  height: 100vh;
  overflow-y: auto;
  /* Above .main (positioned, later in the DOM): on mobile .account-panel
     overflows into .main, which would otherwise eat its clicks. */
  z-index: 2;
}
.side-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
  text-decoration: none;
  color: var(--text);
}
.side-brand-name {
  font-weight: 600;
  font-size: 16px;
  letter-spacing: -0.01em;
}
.side-nav {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 32px;
}
.side-nav-item {
  cursor: pointer;
  padding: 9px 12px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--text-muted);
  text-decoration: none;
}
.side-nav-item:hover {
  background: var(--bg);
  color: var(--text);
}
.side-nav-item.active {
  background: var(--surface-sunk);
  color: var(--text);
}
.side-nav-item .dot {
  width: 6px;
  height: 6px;
}
/* The nav marks where you are with the accent, not the "on" green. */
.side-nav-item .dot-active {
  background: var(--accent);
}
.side-foot {
  margin-top: auto;
  padding-top: 16px;
  border-top: 1px solid var(--border);
}

.main {
  flex: 1;
  min-width: 0;
  position: relative;
}
.main:focus {
  /* Receives focus only programmatically, from the skip link — no pointer
     or keyboard user ever lands here directly, so no ring is needed. */
  outline: none;
}
.main-inner {
  max-width: var(--content-max);
  margin: 0 auto;
  padding: 48px var(--content-gutter) 72px;
}
/* Pages built around a wide table (operations, import). */
.main-inner--wide {
  --content-max: 1440px;
}

@media (max-width: 820px) {
  .app-shell {
    --sidebar-width: 0px;
    --content-gutter: 18px;
    flex-direction: column;
  }
  /* Row 1: brand and account menu, always visible. Row 2: the nav, the one
     strip that scrolls sideways. */
  .sidebar {
    width: 100%;
    display: grid;
    grid-template-columns: auto 1fr auto;
    grid-template-areas: 'brand . foot' 'nav nav nav';
    align-items: center;
    padding: 14px 16px;
    row-gap: 14px;
    border-right: 0;
    border-bottom: 1px solid var(--border);
    height: auto;
    overflow-y: visible;
  }
  .side-brand {
    grid-area: brand;
    margin-bottom: 0 !important;
  }
  .side-nav {
    grid-area: nav;
    flex-direction: row;
    margin-top: 0;
    gap: 6px;
    overflow-x: auto;
  }
  .side-foot {
    grid-area: foot;
    margin-top: 0;
    padding-top: 0;
    border-top: none;
    max-width: 220px;
  }
  .main-inner {
    padding: 24px var(--content-gutter) 88px;
  }
}

@media (max-width: 480px) {
  /* Narrow phones: the 4 labels no longer fit the 820px breakpoint's
     spacing (longer locales like French still might) — tighten the item
     chrome, and fade the trailing edge as a scroll hint for whatever still
     overflows. */
  .side-nav {
    gap: 3px;
    mask-image: linear-gradient(to right, black calc(100% - 20px), transparent);
    -webkit-mask-image: linear-gradient(to right, black calc(100% - 20px), transparent);
  }
  .side-nav-item {
    padding: 14px 6px;
    font-size: 12px;
    gap: 4px;
  }
  .side-nav-item .dot {
    width: 5px;
    height: 5px;
  }
}
</style>
