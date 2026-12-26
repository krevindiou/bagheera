<script setup lang="ts">
// The public pages (sign-in, register, activate, confirm-email-change): what
// Bagheera is, three benefits and a still of the app, beside the page's form.
import AppIcon from '../components/AppIcon.vue';
import LanguageSwitcher from '../components/LanguageSwitcher.vue';
import { operatorPageUrl } from '../runtimeConfig';
import { useSessionStore } from '../stores/session.store';
import PublicPreview from './PublicPreview.vue';

// Signed in (confirming an email change, say), BaseLayout already gives the
// app's bar and main: only the card is drawn.
const session = useSessionStore();

const benefits = ['manual', 'import', 'passkey'] as const;
const REPOSITORY_URL = 'https://github.com/krevindiou/bagheera';
// This instance's own pages, when its operator set them.
const privacyUrl = operatorPageUrl('privacyUrl');
const legalUrl = operatorPageUrl('legalUrl');
</script>

<template>
  <div v-if="session.isAuthenticated" class="auth-signed-in">
    <div class="auth-card">
      <slot />
    </div>
  </div>
  <div v-else class="auth-shell">
    <LanguageSwitcher class="auth-lang-switcher" />
    <main class="public-page">
      <header class="public-intro">
        <span class="logo-mark" aria-hidden="true">B</span>
        <h1 class="public-title">Bagheera</h1>
        <p class="public-lead">{{ $t('auth.public.lead') }}</p>
      </header>
      <div class="auth-card">
        <slot />
      </div>
      <ul class="public-benefits">
        <li v-for="benefit in benefits" :key="benefit">
          <h3>{{ $t(`auth.public.benefits.${benefit}Title`) }}</h3>
          <p>{{ $t(`auth.public.benefits.${benefit}`) }}</p>
        </li>
      </ul>
      <PublicPreview class="public-preview-slot" />
      <p class="public-source">
        <a
          class="public-source-repo"
          :href="REPOSITORY_URL"
          target="_blank"
          rel="noopener noreferrer"
          ><AppIcon name="github" :size="16" />{{ $t('auth.public.source') }}</a
        >
        <template v-if="privacyUrl">
          ·
          <a
            :href="privacyUrl"
            target="_blank"
            rel="noopener noreferrer"
            data-testid="privacy-link"
            >{{ $t('auth.public.privacy') }}</a
          >
        </template>
        <template v-if="legalUrl">
          ·
          <a :href="legalUrl" target="_blank" rel="noopener noreferrer" data-testid="legal-link">{{
            $t('auth.public.legal')
          }}</a>
        </template>
      </p>
    </main>
  </div>
</template>

<style scoped>
.auth-lang-switcher {
  position: absolute;
  top: 20px;
  right: 20px;
  z-index: 1;
}

.auth-signed-in {
  max-width: 440px;
  margin: var(--space-6) auto;
}

.auth-shell {
  min-height: 100vh;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 72px var(--space-5) var(--space-6);
  background: var(--bg);
}

/* Phone: intro, form, benefits; the preview is left out. */
.public-page {
  width: 100%;
  max-width: 1040px;
  display: grid;
  gap: var(--space-5);
  animation: public-enter 0.5s ease-out both;
}
.public-preview-slot {
  display: none;
}

/* Wide: the pitch on the left, the form beside it. */
@media (min-width: 900px) {
  .public-page {
    grid-template-columns: 1fr 400px;
    column-gap: 72px;
    align-items: start;
  }
  .auth-card {
    grid-column: 2;
    grid-row: 1 / span 3;
    align-self: center;
  }
  .public-preview-slot {
    display: block;
  }
}

.public-intro .logo-mark {
  width: 40px;
  height: 40px;
  font-size: 18px;
  border-radius: 10px;
}
.public-title {
  margin: var(--space-3) 0 var(--space-2);
  font-size: 40px;
  letter-spacing: -0.02em;
}
.public-lead {
  margin: 0;
  max-width: 34em;
  font-size: 18px;
  color: var(--text-muted);
}

.public-benefits {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: var(--space-4);
}
.public-benefits h3 {
  margin: 0 0 var(--space-1);
  font-size: 16px;
}
.public-benefits p {
  margin: 0;
  font-size: 15px;
  color: var(--text-muted);
}

.public-source {
  margin: 0;
  font-size: 14px;
  color: var(--text-muted);
}
.public-source-repo {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  vertical-align: bottom;
}

.auth-card :slotted(.auth-title) {
  margin: 0 0 var(--space-4);
  font-size: 24px;
}

.auth-card {
  width: 100%;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 40px 36px;
  box-shadow: var(--shadow-float);
}

@media (max-width: 480px) {
  .auth-card {
    padding: 32px 24px;
  }
}

/* The one entrance, on load. */
@keyframes public-enter {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .public-page {
    animation: none;
  }
}
</style>
