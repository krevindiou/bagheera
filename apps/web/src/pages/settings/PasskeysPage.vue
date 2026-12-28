<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { FIELD_LIMITS } from '@bagheera/reference-data';
import { apiClient } from '../../api/client';
import { errorMessage } from '../../api/errorMessage';
import { queryKeys } from '../../api/queryKeys';
import { unwrap } from '../../api/unwrap';
import { completeStepUp } from '../../api/stepUp';
import { runRegistration } from '../../api/webauthn';
import type { RegistrationFailure } from '../../api/webauthn';
import { useToast } from '../../composables/useToast';
import { useConfirm } from '../../composables/useConfirm';
import IconButton from '../../components/IconButton.vue';
import ListState from '../../components/ListState.vue';
import RowActions from '../../components/RowActions.vue';
import SettingsSection from '../../components/SettingsSection.vue';
import AppIcon from '../../components/AppIcon.vue';
import { formatTimestampDate } from '../../domain/money';
import SettingsTabs from './SettingsTabs.vue';

const { push: toast } = useToast();
const { confirm } = useConfirm();
const { t } = useI18n();
const queryClient = useQueryClient();

const credentialsQuery = useQuery({
  queryKey: queryKeys.webauthnCredentials,
  queryFn: async () => unwrap(await apiClient.GET('/webauthn/credentials')),
});
const credentials = computed(() => credentialsQuery.data.value ?? []);
type Credential = (typeof credentials.value)[number];
const credentialsError = computed(() => credentialsQuery.isLoadingError.value);
const credentialsPending = computed(() => credentialsQuery.isPending.value);
const onlyPasskeyLeft = computed(() => credentials.value.length <= 1);

// The last passkey can't go (the API refuses it too): its menu offers no
// removal, and the hint below the list says why.
const passkeyActions = computed(() => [
  { key: 'rename', label: t('settings.passkeys.rename') },
  ...(onlyPasskeyLeft.value
    ? []
    : [{ key: 'remove', label: t('settings.passkeys.remove'), danger: true }]),
]);

function onPasskeyAction(credential: Credential, key: string) {
  if (key === 'rename') void startRename(credential);
  else void removePasskey(credential);
}

async function reload() {
  await queryClient.invalidateQueries({ queryKey: queryKeys.webauthnCredentials });
}

// A cancelled prompt isn't an error. A Record, so a new failure reason
// can't be left unhandled.
const failureMessage: Record<RegistrationFailure, string | null> = {
  cancelled: null,
  'already-registered': 'settings.passkeys.alreadyRegistered',
  'prompt-failed': 'settings.passkeys.genericError',
  'rate-limited': 'settings.passkeys.genericError',
  rejected: 'settings.passkeys.genericError',
};

const adding = ref(false);

async function addPasskey() {
  adding.value = true;
  try {
    // The API requires a fresh step-up first.
    if (!(await completeStepUp())) {
      toast(t('settings.passkeys.stepUpFailed'), 'error');
      return;
    }

    const result = await runRegistration('/webauthn/registration');
    if (!result.ok) {
      const message = failureMessage[result.reason];
      if (message) toast(t(message), 'error');
      return;
    }

    toast(t('settings.passkeys.added'), 'success');
    await reload();
    // The API names it after the authenticator when it can; open the editor
    // on that name so the member keeps or changes it.
    const added = credentials.value.find((credential) => credential.id === result.credentialId);
    if (added) await startRename(added);
  } finally {
    adding.value = false;
  }
}

const renamingId = ref<string | null>(null);
const renameValue = ref('');
const renaming = ref(false);
// A ref inside v-for is an array; only the row being renamed has the input.
const renameInput = ref<HTMLInputElement[]>([]);

async function startRename(credential: Credential) {
  renamingId.value = credential.id;
  renameValue.value = credential.deviceName ?? '';
  // `autofocus` only applies on page load, not to an input added later.
  await nextTick();
  renameInput.value[0]?.focus();
}

async function saveRename(credential: Credential) {
  const deviceName = renameValue.value.trim();
  if (!deviceName || renaming.value) return;
  renaming.value = true;
  try {
    await patchName(credential, deviceName);
  } finally {
    renaming.value = false;
  }
}

async function patchName(credential: Credential, deviceName: string) {
  const { error, response } = await apiClient.PATCH('/webauthn/credentials/{id}', {
    params: { path: { id: credential.id } },
    body: { deviceName },
  });
  if (!response.ok) {
    toast(errorMessage(error) ?? t('settings.passkeys.genericError'), 'error');
    // Gone (removed from another tab): drop the stale row and its editor.
    if (response.status === 404) {
      if (renamingId.value === credential.id) renamingId.value = null;
      await reload();
    }
    return;
  }
  if (renamingId.value === credential.id) renamingId.value = null;
  toast(t('settings.passkeys.renamed'), 'success');
  await reload();
}

async function removePasskey(credential: Credential) {
  const confirmed = await confirm({
    body: t('settings.passkeys.confirmRemove', {
      name: credential.deviceName || t('settings.passkeys.unnamed'),
    }),
    confirmLabel: t('settings.passkeys.remove'),
    danger: true,
  });
  if (!confirmed) return;
  // Step-up gated, like registration.
  if (!(await completeStepUp())) {
    toast(t('settings.passkeys.stepUpFailed'), 'error');
    return;
  }
  const { error, response } = await apiClient.DELETE('/webauthn/credentials/{id}', {
    params: { path: { id: credential.id } },
  });
  if (!response.ok) {
    toast(errorMessage(error) ?? t('settings.passkeys.genericError'), 'error');
    // Gone (removed from another tab): drop the stale row.
    if (response.status === 404) await reload();
    return;
  }
  toast(t('settings.passkeys.removed'), 'success');
  await reload();
}

// Names the row's Remove button for its own passkey, so a screen reader
// doesn't hear a run of identical "Remove" buttons.
function passkeyActionLabel(action: string, credential: Credential): string {
  return t('common.actionOn', {
    action,
    name: credential.deviceName || t('settings.passkeys.unnamed'),
  });
}
</script>

<template>
  <div>
    <SettingsTabs />
    <SettingsSection
      :title="$t('settings.passkeys.title')"
      :description="$t('settings.passkeys.intro')"
    >
      <p class="settings-hint">{{ $t('settings.passkeys.stepUpHint') }}</p>

      <ListState
        :error="credentialsError"
        :loading="credentialsPending"
        :empty="credentials.length === 0"
        :empty-text="$t('settings.passkeys.empty')"
        error-testid="passkeys-error"
      >
        <div class="table-responsive">
          <table class="table align-middle mb-0">
            <thead>
              <tr>
                <th>{{ $t('settings.passkeys.device') }}</th>
                <th>{{ $t('settings.passkeys.createdAt') }}</th>
                <th>{{ $t('settings.passkeys.lastUsedAt') }}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="credential in credentials" :key="credential.id">
                <td>
                  <form
                    v-if="renamingId === credential.id"
                    class="d-flex gap-1"
                    @submit.prevent="saveRename(credential)"
                    @keydown.esc="renamingId = null"
                  >
                    <input
                      ref="renameInput"
                      v-model="renameValue"
                      type="text"
                      class="form-control form-control-sm"
                      :aria-label="$t('settings.passkeys.deviceNameLabel')"
                      :maxlength="FIELD_LIMITS.DEVICE_NAME"
                    />
                    <IconButton
                      type="submit"
                      icon="check"
                      :disabled="!renameValue.trim() || renaming"
                      :label="$t('settings.passkeys.save')"
                      :aria-label="passkeyActionLabel($t('settings.passkeys.save'), credential)"
                    />
                    <IconButton
                      icon="close"
                      :label="$t('common.cancel')"
                      @click="renamingId = null"
                    />
                  </form>
                  <template v-else>
                    {{ credential.deviceName || $t('settings.passkeys.unnamed') }}
                  </template>
                </td>
                <td>{{ formatTimestampDate(credential.createdAt) }}</td>
                <td>
                  {{
                    credential.lastUsedAt
                      ? formatTimestampDate(credential.lastUsedAt)
                      : $t('settings.passkeys.neverUsed')
                  }}
                </td>
                <td class="text-end">
                  <RowActions
                    :label="credential.deviceName || $t('settings.passkeys.unnamed')"
                    :actions="passkeyActions"
                    @select="onPasskeyAction(credential, $event)"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="onlyPasskeyLeft" class="settings-hint mt-2">
          {{ $t('settings.passkeys.onlyPasskeyHint') }}
        </p>
      </ListState>
      <template #actions>
        <button
          type="button"
          class="btn btn-primary d-inline-flex align-items-center gap-1"
          :disabled="adding"
          @click="addPasskey"
        >
          <AppIcon name="plus" :size="16" />
          {{ $t('settings.passkeys.add') }}
        </button>
      </template>
    </SettingsSection>
  </div>
</template>
