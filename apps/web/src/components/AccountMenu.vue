<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { apiClient } from '../api/client';
import { useToast } from '../composables/useToast';
import { useLocaleSwitch } from '../composables/useLocaleSwitch';
import type { Locale } from '../i18n/locales';
import { useSessionStore } from '../stores/session.store';
import AppIcon from './AppIcon.vue';
import LocaleOptions from './LocaleOptions.vue';
import MenuPopover from './MenuPopover.vue';
import ThemeOptions from './ThemeOptions.vue';

// The top bar's account button: the initials avatar opens the menu.
const session = useSessionStore();
const router = useRouter();
const { t } = useI18n();
const { current, choose } = useLocaleSwitch();
const { push: toast } = useToast();

const open = ref(false);

const initials = computed(() => (session.member?.email ?? '??').slice(0, 2).toUpperCase());

async function pickLocale(locale: Locale): Promise<void> {
  open.value = false;
  await choose(locale);
}

async function signOut(): Promise<void> {
  open.value = false;
  const { response } = await apiClient.POST('/auth/sign-out');
  // The session cookie is httpOnly, so only the server can end it: on a
  // failure the session survives, and looking signed out would hand it to the
  // next person on this browser.
  if (!response.ok) {
    toast(t('home.signOutError'), 'error');
    return;
  }
  session.signingOut = true;
  try {
    session.clear();
    await router.push({ name: 'sign-in' });
  } finally {
    session.signingOut = false;
  }
}
</script>

<template>
  <MenuPopover v-model:open="open" class="account-menu" panel-class="account-panel">
    <template #trigger="{ open: expanded, toggle }">
      <button
        type="button"
        class="account-trigger"
        :aria-label="t('home.accountMenu')"
        :aria-expanded="expanded"
        @click="toggle"
      >
        <span class="account-avatar">{{ initials }}</span>
      </button>
    </template>

    <div class="account-email" :title="session.member?.email">{{ session.member?.email }}</div>
    <router-link
      :to="{ name: 'import' }"
      class="account-settings menu-import"
      data-testid="menu-import"
      @click="open = false"
    >
      {{ t('nav.importStatement') }}
    </router-link>
    <router-link
      :to="{ name: 'accounts' }"
      class="account-settings"
      data-testid="menu-accounts"
      @click="open = false"
    >
      {{ t('nav.accounts') }}
    </router-link>
    <router-link
      :to="{ name: 'settings-profile' }"
      class="account-settings"
      data-testid="menu-settings"
      @click="open = false"
    >
      {{ t('nav.settings') }}
    </router-link>

    <div class="account-divider"></div>
    <div class="account-section-label">{{ t('language.label') }}</div>
    <LocaleOptions :current="current" @pick="pickLocale" />

    <div class="account-divider"></div>
    <div class="account-section-label">{{ t('theme.label') }}</div>
    <ThemeOptions />

    <div class="account-divider"></div>
    <button type="button" class="account-logout" @click="signOut">
      <AppIcon name="logout" :size="13" />
      {{ t('home.signOut') }}
    </button>
  </MenuPopover>
</template>

<style scoped>
.account-menu {
  position: relative;
}
.account-trigger {
  display: flex;
  align-items: center;
  justify-content: center;
  /* Touch target; the avatar inside stays 32px. */
  min-width: 44px;
  min-height: 44px;
  background: none;
  border: 1px solid transparent;
  border-radius: var(--radius-pill);
  padding: 0;
  cursor: pointer;
  color: inherit;
}
.account-trigger:hover,
.account-trigger[aria-expanded='true'] {
  background: var(--bg);
  border-color: var(--border-strong);
}
.account-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--surface-sunk);
  border: 1px solid var(--border-strong);
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 600;
  text-transform: uppercase;
}
.account-email {
  padding: 8px 9px 6px;
  font-size: 13px;
  color: var(--text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.account-settings {
  display: block;
  padding: 9px;
  border-radius: 5px;
  font-size: 13px;
  font-weight: 500;
  color: var(--text);
  text-decoration: none;
}
.account-settings:hover {
  background: var(--bg);
}
.account-section-label {
  padding: 8px 9px 4px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-faint);
}
/* For phones only: from 720px the top bar shows its own Import button. */
@media (min-width: 720px) {
  .menu-import {
    display: none;
  }
}
.account-divider {
  height: 1px;
  background: var(--border);
  margin: 4px 0;
}
.account-logout {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  background: none;
  border: none;
  padding: 9px;
  border-radius: 5px;
  font-size: 13px;
  font-weight: 500;
  color: var(--danger);
  cursor: pointer;
  text-align: left;
}
.account-logout:hover {
  background: var(--danger-soft);
}
</style>
