<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import ConfirmModal from '../components/ConfirmModal.vue';
import ToastContainer from '../components/ToastContainer.vue';
import { useSessionStore } from '../stores/session.store';
import AppTabBar from './AppTabBar.vue';
import AppTopBar from './AppTopBar.vue';
import NewOperationDialog from './NewOperationDialog.vue';
import { newOperationOpen } from './useNewOperation';

const session = useSessionStore();
const route = useRoute();

const isAuthenticated = computed(() => session.isAuthenticated);
const width = computed(() => route.meta.width ?? 'work');

const mainContent = ref<HTMLElement | null>(null);

// Plain <a href="#...">, not <router-link>: history mode wouldn't intercept
// it, but a hash jump doesn't reliably move focus across browsers — so do it
// ourselves and keep the URL untouched.
function focusMainContent(event: MouseEvent): void {
  event.preventDefault();
  mainContent.value?.focus();
}
</script>

<template>
  <div v-if="isAuthenticated" class="app-shell">
    <a href="#main-content" class="skip-link visually-hidden-focusable" @click="focusMainContent">
      {{ $t('app.skipToContent') }}
    </a>
    <AppTopBar />

    <main id="main-content" ref="mainContent" tabindex="-1" class="main">
      <div class="main-inner" :class="`main-inner--${width}`">
        <router-view />
      </div>
    </main>

    <AppTabBar />
    <NewOperationDialog v-if="newOperationOpen" />
  </div>

  <router-view v-else />

  <!-- Mounted once, signed in or out: they render useConfirm/useToast's
       shared state. -->
  <ConfirmModal />
  <ToastContainer />
</template>

<style scoped>
.app-shell {
  /* Also read by fixed overlays inside pages (BottomBar), which can't sit in
     the flow but must line up with the content column. */
  --content-gutter: 32px;
  min-height: 100vh;
  background: var(--bg);
}
.skip-link {
  position: fixed;
  top: 12px;
  left: 12px;
  z-index: 1031;
  padding: 8px 14px;
  border-radius: 6px;
  background: var(--accent);
  color: var(--on-accent);
  text-decoration: none;
}
.main:focus {
  /* Receives focus only programmatically, from the skip link — no pointer
     or keyboard user ever lands here directly, so no ring is needed. */
  outline: none;
}
.main-inner {
  max-width: var(--content-max);
  margin: 0 auto;
  padding: 40px var(--content-gutter) 72px;
}
/* --content-max includes the gutters, as BottomBar's inner row expects. */
.main-inner--work {
  --content-max: calc(var(--width-work) + 2 * var(--content-gutter));
}
.main-inner--reading {
  --content-max: calc(var(--width-reading) + 2 * var(--content-gutter));
}

@media (max-width: 719.98px) {
  .app-shell {
    --content-gutter: 16px;
  }
  .main-inner {
    padding: 20px var(--content-gutter) calc(32px + var(--tab-bar-height, 0px));
  }
}
</style>
