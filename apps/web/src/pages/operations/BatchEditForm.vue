<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { apiClient } from '../../api/client';
import { errorMessage } from '../../api/errorMessage';
import CategorySelect from '../../components/CategorySelect.vue';
import CheckboxList from '../../components/CheckboxList.vue';
import AppDialog from '../../components/AppDialog.vue';
import FormField from '../../components/FormField.vue';
import TagsInput from '../../components/TagsInput.vue';
import { useConfirm } from '../../composables/useConfirm';
import { useCategoriesQuery, useOperationTagsQuery } from '../../composables/useReferenceQueries';
import { useToast } from '../../composables/useToast';
import { useTypedReferenceData } from '../../composables/useTypedReferenceData';
import type { Operation } from '../../domain/referenceData';

// Sets the category and adds/removes tags on the selected operations at
// once; the API applies all of it or nothing (see its batch.service.ts).
const props = defineProps<{ operations: Operation[] }>();
const emit = defineEmits<{ done: []; close: [] }>();

const { categories } = useCategoriesQuery();
const { operationTags } = useOperationTagsQuery();
const { confirm } = useConfirm();
const { push: toast } = useToast();
const { t } = useI18n();

// A category fits one type only, so none is offered for a mixed selection.
const types = computed(
  () => new Set(props.operations.map((o) => (o.debit === null ? 'credit' : 'debit'))),
);
const type = computed(() => (types.value.size === 1 ? [...types.value][0] : undefined));
const { groupedCategories } = useTypedReferenceData(
  type,
  () => categories.value,
  () => [],
);

// A mixed selection disables the category checkbox: start on the tags.
onMounted(() => {
  if (type.value === undefined) {
    document.getElementById('batch-edit-add-tags')?.focus({ preventScroll: true });
  }
});

const changeCategory = ref(false);
// '' is "No category".
const categoryId = ref('');
const addTags = ref<string[]>([]);
const removeTags = ref<string[]>([]);
const isSubmitting = ref(false);

// The selection's tags, once each whatever their case, in alphabetical order.
const presentTags = computed(() => {
  const byKey = new Map<string, string>();
  for (const tag of props.operations.flatMap((o) => o.tags)) {
    if (!byKey.has(tag.toLowerCase())) byKey.set(tag.toLowerCase(), tag);
  }
  return [...byKey.values()]
    .sort((a, b) => a.localeCompare(b))
    .map((tag) => ({ id: tag, label: tag }));
});

const hasChanges = computed(
  () => changeCategory.value || addTags.value.length > 0 || removeTags.value.length > 0,
);

async function onSubmit() {
  const ids = props.operations.map((o) => o.id);
  const confirmed = await confirm({
    body: t('operations.batch.confirmUpdate', ids.length),
    confirmLabel: t('operations.batch.updateConfirmLabel'),
  });
  if (!confirmed) return;

  isSubmitting.value = true;
  const { data, error, response } = await apiClient.POST('/operations/batch/update', {
    body: {
      ids,
      ...(changeCategory.value && { categoryId: categoryId.value || null }),
      addTags: addTags.value,
      removeTags: removeTags.value,
    },
  });
  isSubmitting.value = false;

  // A rejected batch changed nothing: the form stays open to fix it.
  if (!response.ok) {
    toast(errorMessage(error) ?? t('operations.genericError'), 'error');
    return;
  }
  // Every id dropped (see BatchBar.vue): nothing changed, but reload.
  if (!data?.updatedCount) {
    toast(t('operations.genericError'), 'error');
  } else {
    toast(t('operations.batch.updated'), 'success');
  }
  emit('done');
}
</script>

<template>
  <AppDialog
    :title="$t('operations.batch.editTitle', operations.length)"
    :dirty="hasChanges"
    novalidate
    data-testid="batch-edit-form"
    @submit="onSubmit"
    @close="emit('close')"
  >
    <div class="form-check mb-2">
      <input
        id="batch-edit-change-category"
        v-model="changeCategory"
        v-autofocus="type !== undefined"
        class="form-check-input"
        type="checkbox"
        :disabled="type === undefined"
      />
      <label class="form-check-label" for="batch-edit-change-category">
        {{ $t('operations.batch.changeCategory') }}
      </label>
    </div>
    <FormField
      :label="$t('operations.category')"
      for="batch-edit-category"
      :hint="type === undefined ? $t('operations.batch.mixedTypes') : undefined"
    >
      <CategorySelect
        id="batch-edit-category"
        v-model="categoryId"
        :groups="groupedCategories"
        :all-categories="categories"
        :empty-label="$t('operations.noCategory')"
        :disabled="!changeCategory"
      />
    </FormField>

    <FormField :label="$t('operations.batch.addTags')" for="batch-edit-add-tags">
      <TagsInput id="batch-edit-add-tags" v-model="addTags" :suggestions="operationTags" />
    </FormField>

    <FormField
      v-if="presentTags.length > 0"
      :label="$t('operations.batch.removeTags')"
      for="batch-edit-remove-tags"
    >
      <CheckboxList id="batch-edit-remove-tags" v-model="removeTags" :items="presentTags" />
    </FormField>

    <template #actions>
      <button type="submit" class="btn btn-primary" :disabled="!hasChanges || isSubmitting">
        {{ $t('operations.batch.submit') }}
      </button>
    </template>
  </AppDialog>
</template>
