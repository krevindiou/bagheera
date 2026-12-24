<script setup lang="ts">
import { ref, useId } from 'vue';
import { useEscapeKey } from '../composables/useEscapeKey';
import { useFocusTrap } from '../composables/useFocusTrap';

// Mounted only while a confirmation is pending (see ConfirmModal.vue), so
// useFocusTrap's mount/unmount lifecycle — capture, trap, restore — applies
// the same way it does for AppDialog.
defineProps<{
  title?: string;
  body: string;
  note?: string;
  confirmLabel?: string;
  danger: boolean;
}>();
const emit = defineEmits<{ confirm: []; cancel: [] }>();

const titleId = useId();
const bodyId = `${titleId}-body`;

const dialog = ref<HTMLElement | null>(null);
useEscapeKey(() => emit('cancel'));
useFocusTrap(dialog);
</script>

<template>
  <div class="modal d-block" tabindex="-1">
    <div
      ref="dialog"
      class="modal-dialog modal-dialog-centered"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="titleId"
      :aria-describedby="bodyId"
    >
      <div class="modal-content">
        <div class="modal-header">
          <h2 :id="titleId" class="modal-title h5">{{ title ?? $t('common.confirmTitle') }}</h2>
        </div>
        <div :id="bodyId" class="modal-body">
          {{ body }}
          <strong v-if="note" class="d-block mt-2">{{ note }}</strong>
        </div>
        <!-- Cancel left, the action right, as in every AppDialog. -->
        <div class="modal-footer">
          <!-- Cancel is the safe default focus target for a destructive action. -->
          <button
            v-autofocus
            type="button"
            class="btn btn-outline-secondary"
            @click="emit('cancel')"
          >
            {{ $t('common.cancel') }}
          </button>
          <button
            type="button"
            class="btn"
            :class="danger ? 'btn-danger' : 'btn-primary'"
            @click="emit('confirm')"
          >
            {{ confirmLabel ?? $t('common.ok') }}
          </button>
        </div>
      </div>
    </div>
  </div>
  <div class="modal-backdrop show"></div>
</template>

<style scoped>
.modal-content {
  --ui-modal-bg: var(--surface);
  --ui-modal-color: var(--text);
  --ui-modal-border-color: var(--border);
  box-shadow: var(--ui-box-shadow);
}
.modal-header,
.modal-footer {
  border-color: var(--border);
}
.modal-footer {
  justify-content: space-between;
}
</style>
