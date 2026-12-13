<script setup lang="ts">
import { computed, ref } from 'vue';
import { apiClient } from '../../api/client';
import AppIcon from '../../components/AppIcon.vue';
import BatchBar, { type BatchAction } from '../../components/BatchBar.vue';
import type { Operation } from '../../domain/referenceData';
import BatchEditForm from './BatchEditForm.vue';
import { deleteConfirmKey } from './deleteConfirm';

// `operations` are the rows the ids are picked from, to tell transfers apart.
const props = defineProps<{ selectedIds: string[]; operations: Operation[] }>();
const emit = defineEmits<{ done: [] }>();

const actions: BatchAction[] = [
  {
    labelKey: 'operations.batch.delete',
    successKey: 'operations.batch.deleted',
    errorKey: 'operations.genericError',
    confirmKey: (ids) => {
      const selected = new Set(ids);
      return deleteConfirmKey(props.operations.filter(({ id }) => selected.has(id)));
    },
    confirmLabelKey: 'common.delete',
    icon: 'trash',
    testid: 'batch-delete',
    danger: true,
    async run(ids) {
      const { data, response } = await apiClient.POST('/operations/batch/delete', {
        body: { ids },
      });
      if (!response.ok) return null;
      return data?.deletedCount ?? 0;
    },
  },
  {
    labelKey: 'operations.batch.reconcile',
    successKey: 'operations.batch.reconciled',
    errorKey: 'operations.genericError',
    confirmKey: 'operations.batch.confirmReconcile',
    confirmLabelKey: 'operations.batch.reconcileConfirmLabel',
    icon: 'check',
    testid: 'batch-reconcile',
    async run(ids) {
      const { data, response } = await apiClient.POST('/operations/batch/reconcile', {
        body: { ids },
      });
      if (!response.ok) return null;
      return data?.reconciledCount ?? 0;
    },
  },
  {
    labelKey: 'operations.batch.unreconcile',
    successKey: 'operations.batch.unreconciled',
    errorKey: 'operations.genericError',
    confirmKey: 'operations.batch.confirmUnreconcile',
    confirmLabelKey: 'operations.batch.unreconcileConfirmLabel',
    icon: 'close',
    testid: 'batch-unreconcile',
    async run(ids) {
      const { data, response } = await apiClient.POST('/operations/batch/reconcile', {
        body: { ids, reconciled: false },
      });
      if (!response.ok) return null;
      return data?.reconciledCount ?? 0;
    },
  },
];

const editing = ref(false);
const selectedOperations = computed(() => {
  const selected = new Set(props.selectedIds);
  return props.operations.filter(({ id }) => selected.has(id));
});

function onEdited() {
  editing.value = false;
  emit('done');
}
</script>

<template>
  <BatchBar
    :selected-ids="selectedIds"
    :actions="actions"
    data-testid="batch-actions"
    @done="emit('done')"
  >
    <button
      type="button"
      class="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-2"
      data-testid="batch-edit"
      @click="editing = true"
    >
      <AppIcon name="edit" :size="14" />
      {{ $t('operations.batch.edit') }}
    </button>
  </BatchBar>
  <BatchEditForm
    v-if="editing"
    :operations="selectedOperations"
    @done="onEdited"
    @close="editing = false"
  />
</template>
