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
const credentialsError = computed(() => credentialsQuery.isError.value);
const credentialsPending = computed(() => credentialsQuery.isPending.value);
const onlyPasskeyLeft = computed(() => credentials.value.length <= 1);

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

const deviceName = ref('');
const adding = ref(false);

async function addPasskey() {
  adding.value = true;
  try {
    // The API requires a fresh step-up first.
    if (!(await completeStepUp())) {
      toast(t('settings.passkeys.stepUpFailed'), 'error');
      return;
    }

    const result = await runRegistration('/webauthn/registration', {
      verifyBody: { deviceName: deviceName.value.trim() || undefined },
    });
    if (!result.ok) {
      const message = failureMessage[result.reason];
      if (message) toast(t(message), 'error');
      return;
    }

    deviceName.value = '';
    toast(t('settings.passkeys.added'), 'success');
    await reload();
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
    return;
  }
  renamingId.value = null;
  toast(t('settings.passkeys.renamed'), 'success');
  await reload();
}

async function removePasskey(credential: Credential) {
  // The button is already disabled in that case — this only guards against
  // the list going stale (e.g. another tab removed a passkey meanwhile).
  if (credentials.value.length <= 1) {
    toast(t('settings.passkeys.lastPasskeyError'), 'error');
    return;
  }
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
    <p class="text-muted" style="max-width: 460px">{{ $t('settings.passkeys.intro') }}</p>
    <p class="text-muted" style="max-width: 460px; font-size: 13.5px">
      {{ $t('settings.passkeys.stepUpHint') }}
    </p>

    <div style="max-width: 460px">
      <div class="d-flex gap-2 align-items-end mb-3">
        <div class="flex-grow-1">
          <label class="form-label" for="passkey-device-name">
            {{ $t('settings.passkeys.deviceNameLabel') }}
          </label>
          <input
            id="passkey-device-name"
            v-model="deviceName"
            type="text"
            class="form-control"
            :maxlength="FIELD_LIMITS.DEVICE_NAME"
            :placeholder="$t('settings.passkeys.deviceNamePlaceholder')"
          />
        </div>
        <button
          type="button"
          class="btn btn-primary d-inline-flex align-items-center gap-1"
          :disabled="adding"
          @click="addPasskey"
        >
          <AppIcon name="plus" :size="16" />
          {{ $t('settings.passkeys.add') }}
        </button>
      </div>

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
                      v-model="renameValue"
                      type="text"
                      class="form-control form-control-sm"
                      :aria-label="$t('settings.passkeys.deviceNameLabel')"
                      ref="renameInput"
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
                <td class="text-end text-nowrap">
                  <IconButton
                    icon="edit"
                    :label="$t('settings.passkeys.rename')"
                    :aria-label="passkeyActionLabel($t('settings.passkeys.rename'), credential)"
                    @click="startRename(credential)"
                  />
                  <IconButton
                    icon="trash"
                    danger
                    :disabled="onlyPasskeyLeft"
                    :label="$t('settings.passkeys.remove')"
                    :aria-label="passkeyActionLabel($t('settings.passkeys.remove'), credential)"
                    @click="removePasskey(credential)"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="onlyPasskeyLeft" class="text-muted mt-2" style="font-size: 13.5px">
          {{ $t('settings.passkeys.onlyPasskeyHint') }}
        </p>
      </ListState>
    </div>
  </div>
</template>
