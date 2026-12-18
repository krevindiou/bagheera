<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useTheme, type ThemePreference } from '../composables/useTheme';
import AppIcon from './AppIcon.vue';

// The account menu's theme buttons: Light, Dark or the system's, the current
// one checked; the choice applies at once and stays on this browser.
const { t } = useI18n();
const { preference, setPreference } = useTheme();
const choices: ThemePreference[] = ['light', 'dark', 'system'];
</script>

<template>
  <div role="group" :aria-label="t('theme.label')">
    <button
      v-for="choice in choices"
      :key="choice"
      type="button"
      class="menu-option"
      :class="{ selected: choice === preference }"
      :aria-pressed="choice === preference"
      @click="setPreference(choice)"
    >
      {{ t(`theme.${choice}`) }}
      <AppIcon v-if="choice === preference" name="check" class="menu-check" :size="12" />
    </button>
  </div>
</template>
