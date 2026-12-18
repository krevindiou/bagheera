<script setup lang="ts">
import { ref, useId } from 'vue';
import { useI18n } from 'vue-i18n';
import { useConfirm } from '../composables/useConfirm';
import { useEscapeKey } from '../composables/useEscapeKey';
import { useFocusTrap } from '../composables/useFocusTrap';
import AppIcon from './AppIcon.vue';

// A centred modal form: titled header with a close button, the <form>, and
// a footer with Cancel then the #actions buttons. Attributes land on the
// <form>; the native submit is prevented before `submit` is emitted with
// its event, so a vee-validate `handleSubmit(...)` or a plain handler both
// work. Backdrop, close button, Cancel and Escape all ask to close: at once, or after a "discard?" confirmation when `dirty`.
//
// Not a native <dialog>: showModal() would put it in the top layer, above
// ConfirmDialog and the toasts, which stack by z-index.
defineOptions({ inheritAttrs: false });

const props = defineProps<{ title: string; subtitle?: string; dirty?: boolean }>();
const emit = defineEmits<{ submit: [event: Event]; close: [] }>();

const { t } = useI18n();
const { state: confirmState, confirm } = useConfirm();

const titleId = useId();
const subtitleId = `${titleId}-subtitle`;

async function requestClose() {
  if (
    props.dirty &&
    !(await confirm({
      title: t('common.discardTitle'),
      body: t('common.discardBody'),
      confirmLabel: t('common.discard'),
      danger: true,
    }))
  ) {
    return;
  }
  emit('close');
}

const panel = ref<HTMLElement | null>(null);
// The confirmation on top handles its own Escape.
useEscapeKey(() => {
  if (!confirmState.visible) void requestClose();
});
useFocusTrap(panel);
</script>

<template>
  <div class="dialog-backdrop" @click.self="requestClose">
    <div
      ref="panel"
      class="dialog-panel"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="titleId"
      :aria-describedby="subtitle ? subtitleId : undefined"
    >
      <div class="dialog-header">
        <div>
          <h2 :id="titleId" class="dialog-title">{{ title }}</h2>
          <p v-if="subtitle" :id="subtitleId" class="form-text mb-0">{{ subtitle }}</p>
        </div>
        <button
          type="button"
          class="dialog-close"
          :aria-label="$t('common.close')"
          @click="requestClose"
        >
          <AppIcon name="close" :size="18" />
        </button>
      </div>

      <form v-bind="$attrs" class="dialog-form" @submit.prevent="emit('submit', $event)">
        <div class="dialog-body">
          <slot />
        </div>
        <div class="dialog-actions">
          <button
            type="button"
            class="btn btn-outline-secondary"
            data-testid="dialog-cancel"
            @click="requestClose"
          >
            {{ $t('common.cancel') }}
          </button>
          <span class="dialog-actions-main">
            <slot name="actions" />
          </span>
        </div>
      </form>
    </div>
  </div>
</template>

<style scoped>
.dialog-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1050;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-5);
  background: rgba(28, 25, 23, 0.4);
}
.dialog-panel {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 560px;
  max-height: calc(100dvh - 2 * var(--space-5));
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: 0 24px 48px -16px rgba(28, 25, 23, 0.28);
}
.dialog-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-4);
  padding: var(--space-5) var(--space-5) var(--space-3);
}
.dialog-title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
}
.dialog-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin: -10px -10px 0 0;
  color: var(--text-muted);
  background: none;
  border: none;
  border-radius: var(--radius-pill);
  cursor: pointer;
}
.dialog-close:hover {
  color: var(--text);
  background: var(--surface-sunk);
}
.dialog-form {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.dialog-body {
  overflow-y: auto;
  padding: var(--space-2) var(--space-5) var(--space-4);
}
.dialog-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-4) var(--space-5);
  border-top: 1px solid var(--border);
}
.dialog-actions-main {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-left: auto;
}
@media (max-width: 719.98px) {
  .dialog-backdrop {
    padding: 0;
  }
  .dialog-panel {
    max-width: none;
    height: 100dvh;
    max-height: none;
    border: none;
    border-radius: 0;
  }
  .dialog-form {
    flex: 1;
  }
  .dialog-body {
    flex: 1;
  }
}
</style>
