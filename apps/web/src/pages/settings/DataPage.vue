<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { MAX_VALUE_DATE, MIN_VALUE_DATE } from '@bagheera/reference-data';
import { apiClient } from '../../api/client';
import { errorMessage } from '../../api/errorMessage';
import { completeStepUp } from '../../api/stepUp';
import FormField from '../../components/FormField.vue';
import SettingsSection from '../../components/SettingsSection.vue';
import { useConfirm } from '../../composables/useConfirm';
import { useToast } from '../../composables/useToast';
import { today } from '../../domain/money';
import { useSessionStore } from '../../stores/session.store';
import SettingsTabs from './SettingsTabs.vue';

const { t, locale } = useI18n();
const { push: toast } = useToast();
const session = useSessionStore();
const router = useRouter();
const { confirm } = useConfirm();

const dateFrom = ref('');
const dateTo = ref('');
const exporting = ref(false);
const dateRangeInvalid = computed(
  () => !!dateFrom.value && !!dateTo.value && dateTo.value < dateFrom.value,
);

// bagheera-operations-2026-12-24.csv, plus the range when one is given.
function fileName(from: string, to: string): string {
  const range = [from, to].filter(Boolean).join('_');
  return `bagheera-operations-${today(session.member?.timeZone)}${range ? `_${range}` : ''}.csv`;
}

// As FileSaver.js does: long enough for any browser to have read the file.
const REVOKE_DELAY_MS = 40_000;

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Safari reads the blob after click() returns: freed at once, it saves nothing.
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}

async function exportOperations() {
  if (dateRangeInvalid.value || exporting.value) return;
  exporting.value = true;
  // The range as submitted: the fields stay editable during the passkey prompt.
  const from = dateFrom.value;
  const to = dateTo.value;
  try {
    // The export consumes a step-up proof: the whole ledger in one request.
    if (!(await completeStepUp())) {
      toast(t('settings.data.stepUpFailed'), 'error');
      return;
    }
    const { data, error, response } = await apiClient.POST('/operations/export', {
      body: { dateFrom: from || undefined, dateTo: to || undefined },
      parseAs: 'blob',
    });
    if (!response.ok || !data) {
      toast(errorMessage(error) ?? t('settings.data.genericError'), 'error');
      return;
    }
    download(data, fileName(from, to));
    toast(t('settings.data.exported'), 'success');
  } catch {
    // The API cuts a response it can't finish: the download never looks whole.
    toast(t('settings.data.genericError'), 'error');
  } finally {
    exporting.value = false;
  }
}

const deleting = ref(false);

async function deleteAccount() {
  if (deleting.value) return;
  const confirmed = await confirm({
    title: t('settings.data.deleteTitle'),
    body: t('settings.data.confirmDelete'),
    note: t('settings.data.confirmDeleteNote'),
    confirmLabel: t('settings.data.confirmDeleteLabel'),
    danger: true,
  });
  if (!confirmed) return;
  deleting.value = true;
  try {
    if (!(await completeStepUp())) {
      toast(t('settings.data.stepUpFailed'), 'error');
      return;
    }
    const { error, response } = await apiClient.DELETE('/members/me');
    if (!response.ok) {
      toast(errorMessage(error) ?? t('settings.data.genericError'), 'error');
      return;
    }
    // As AccountMenu's sign-out: the session is gone server-side.
    session.signingOut = true;
    try {
      session.clear();
      await router.push({ name: 'sign-in' });
      toast(t('settings.data.deleted'), 'success');
    } finally {
      session.signingOut = false;
    }
  } finally {
    deleting.value = false;
  }
}
</script>

<template>
  <div>
    <SettingsTabs />
    <div class="settings-stack">
      <form novalidate @submit.prevent="exportOperations">
        <SettingsSection
          :title="$t('settings.data.exportTitle')"
          :description="$t('settings.data.exportIntro')"
        >
          <div class="row">
            <FormField class="col" :label="$t('settings.data.dateFrom')" for="export-date-from">
              <input
                id="export-date-from"
                v-model="dateFrom"
                type="date"
                :min="MIN_VALUE_DATE"
                :max="MAX_VALUE_DATE"
                :lang="locale"
                class="form-control"
              />
            </FormField>
            <FormField
              class="col"
              :label="$t('settings.data.dateTo')"
              for="export-date-to"
              :error="dateRangeInvalid ? $t('common.dateRangeInvalid') : undefined"
            >
              <input
                id="export-date-to"
                v-model="dateTo"
                type="date"
                :min="MIN_VALUE_DATE"
                :max="MAX_VALUE_DATE"
                :lang="locale"
                class="form-control"
                :class="{ 'is-invalid': dateRangeInvalid }"
              />
            </FormField>
          </div>
          <p class="settings-hint">{{ $t('settings.data.stepUpHint') }}</p>
          <template #actions>
            <button
              type="submit"
              class="btn btn-primary"
              data-testid="export-operations"
              :disabled="exporting || dateRangeInvalid"
            >
              {{ $t('settings.data.export') }}
            </button>
          </template>
        </SettingsSection>
      </form>
      <SettingsSection
        :title="$t('settings.data.deleteTitle')"
        :description="$t('settings.data.deleteIntro')"
      >
        <p><strong>{{ $t('settings.data.exportWarning') }}</strong></p>
        <p class="settings-hint">{{ $t('settings.data.stepUpHint') }}</p>
        <template #actions>
          <button
            type="button"
            class="btn btn-outline-danger"
            data-testid="delete-account"
            :disabled="deleting"
            @click="deleteAccount"
          >
            {{ $t('settings.data.delete') }}
          </button>
        </template>
      </SettingsSection>
    </div>
  </div>
</template>
