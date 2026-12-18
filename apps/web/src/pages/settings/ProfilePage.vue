<script setup lang="ts">
import { computed } from 'vue';
import { useForm } from 'vee-validate';
import { toTypedSchema } from '../../composables/toTypedSchema';
import { useI18n } from 'vue-i18n';
import { apiClient } from '../../api/client';
import { errorMessage } from '../../api/errorMessage';
import { completeStepUp } from '../../api/stepUp';
import { useSessionStore } from '../../stores/session.store';
import { focusFirstInvalid } from '../../composables/focusFirstInvalid';
import { useToast } from '../../composables/useToast';
import { profileSchema, type ProfileForm } from './settings.schemas';
import SettingsTabs from './SettingsTabs.vue';
import FormField from '../../components/FormField.vue';
import SettingsSection from '../../components/SettingsSection.vue';
import TimeZoneForm from './TimeZoneForm.vue';

const session = useSessionStore();
const { push: toast } = useToast();
const { t } = useI18n();

const { defineField, handleSubmit, errors, isSubmitting } = useForm<ProfileForm>({
  validationSchema: toTypedSchema(profileSchema),
  initialValues: { email: session.member?.email ?? '' },
});
const [email, emailAttrs] = defineField('email');

// The API only mails a confirmation link for a new address, so saving the
// current one would promise a link that never comes.
const isUnchanged = computed(
  () =>
    (email.value ?? '').trim().toLowerCase() === (session.member?.email ?? '').trim().toLowerCase(),
);

const onSubmit = handleSubmit(async (values) => {
  if (isUnchanged.value) {
    return;
  }

  const stepUpOk = await completeStepUp();
  if (!stepUpOk) {
    toast(t('settings.profile.stepUpFailed'), 'error');
    return;
  }

  const { error, response } = await apiClient.POST('/members/profile', {
    body: values,
  });

  if (!response.ok) {
    const message = errorMessage(error) ?? t('settings.profile.genericError');
    toast(message, 'error');
    return;
  }

  // The email only changes once the emailed link is clicked.
  toast(t('settings.profile.success'), 'success');
}, focusFirstInvalid);
</script>

<template>
  <div>
    <SettingsTabs />

    <div class="settings-stack">
      <form novalidate @submit="onSubmit">
        <SettingsSection :title="$t('settings.profile.email')">
          <FormField
            :label="$t('settings.profile.email')"
            for="profile-email"
            :error="errors.email && $t('auth.validation.email')"
          >
            <input
              id="profile-email"
              v-model="email"
              v-bind="emailAttrs"
              v-autofocus
              type="email"
              inputmode="email"
              autocomplete="email"
              class="form-control"
              :class="{ 'is-invalid': errors.email }"
            />
          </FormField>

          <p class="settings-hint">{{ $t('settings.profile.stepUpHint') }}</p>
          <template #actions>
            <button type="submit" class="btn btn-primary" :disabled="isSubmitting || isUnchanged">
              {{ $t('settings.profile.submit') }}
            </button>
          </template>
        </SettingsSection>
      </form>

      <TimeZoneForm />
    </div>
  </div>
</template>
