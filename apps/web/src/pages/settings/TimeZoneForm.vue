<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { apiClient } from '../../api/client';
import { errorMessage } from '../../api/errorMessage';
import FormField from '../../components/FormField.vue';
import SettingsSection from '../../components/SettingsSection.vue';
import { timeZoneOptions } from './timeZoneOptions';
import { useToast } from '../../composables/useToast';
import { useSessionStore } from '../../stores/session.store';

// The zone the member's "today" follows — a new operation's default date,
// the dashboard's previous month, when scheduled operations fall due. A
// preference like the language, so saved without a passkey confirmation.
const session = useSessionStore();
const { push: toast } = useToast();
const { t } = useI18n();

const timeZone = ref(session.member?.timeZone ?? 'UTC');
const isSubmitting = ref(false);

// Every zone this browser knows, plus the stored one in case it isn't
// among them; by region, each named by its city and its offset today.
const groups = timeZoneOptions(
  [...new Set([...Intl.supportedValuesOf('timeZone'), timeZone.value])],
  new Date(),
);

async function onSubmit(): Promise<void> {
  isSubmitting.value = true;
  // The select stays editable while the save is answering.
  const sent = timeZone.value;
  try {
    const { error, response } = await apiClient.POST('/members/time-zone', {
      body: { timeZone: sent },
    });
    if (!response.ok) {
      toast(errorMessage(error) ?? t('settings.timeZone.genericError'), 'error');
      return;
    }
    session.setTimeZone(sent);
    toast(t('settings.timeZone.success'), 'success');
  } finally {
    isSubmitting.value = false;
  }
}
</script>

<template>
  <form novalidate @submit.prevent="onSubmit">
    <SettingsSection :title="$t('settings.timeZone.label')">
      <FormField
        :label="$t('settings.timeZone.label')"
        label-hidden
        for="profile-time-zone"
        :hint="$t('settings.timeZone.hint')"
      >
        <select id="profile-time-zone" v-model="timeZone" class="form-select">
          <optgroup v-for="group in groups" :key="group.region" :label="group.region">
            <option v-for="zone in group.zones" :key="zone.value" :value="zone.value">
              {{ zone.label }}
            </option>
          </optgroup>
        </select>
      </FormField>

      <template #actions>
        <button
          type="submit"
          class="btn btn-primary"
          :disabled="isSubmitting || timeZone === session.member?.timeZone"
        >
          {{ $t('settings.timeZone.submit') }}
        </button>
      </template>
    </SettingsSection>
  </form>
</template>
