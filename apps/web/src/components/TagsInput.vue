<script setup lang="ts">
import { FIELD_LIMITS } from '@bagheera/reference-data';
import { computed, nextTick, ref } from 'vue';
import AppIcon from './AppIcon.vue';

// Free tags as removable chips. Enter (or a comma, or leaving the field)
// adds the typed tag, spelled as a known one when it matches it but for
// case; a tag already there, case-insensitively, is not added twice. `id`
// lands on the text input, so the caller's FormField label names it.
const props = defineProps<{ id: string; suggestions: string[] }>();
const model = defineModel<string[]>({ default: () => [] });
const draft = ref('');
const input = ref<HTMLInputElement | null>(null);

const sameTag = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const full = computed(() => model.value.length >= FIELD_LIMITS.TAGS_PER_OPERATION);
const available = computed(() =>
  props.suggestions.filter((tag) => !model.value.some((taken) => sameTag(taken, tag))),
);

function add() {
  const typed = draft.value.trim();
  draft.value = '';
  if (!typed || full.value || model.value.some((taken) => sameTag(taken, typed))) return;
  model.value = [...model.value, props.suggestions.find((tag) => sameTag(tag, typed)) ?? typed];
}

// Focus moves to the field, as the removed chip's button leaves the page.
// The field is read-only, not disabled, once full: disabling it would drop
// the focus of whoever just typed the last tag, and take it out of Tab order.
async function remove(tag: string) {
  model.value = model.value.filter((taken) => taken !== tag);
  await nextTick();
  input.value?.focus();
}

function onKeydown(event: KeyboardEvent) {
  // An empty field leaves Enter to submit the form.
  if ((event.key === 'Enter' || event.key === ',') && draft.value.trim()) {
    event.preventDefault();
    add();
  }
}
</script>

<template>
  <div>
    <ul v-if="model.length" class="list-inline mb-1">
      <li
        v-for="tag in model"
        :key="tag"
        class="list-inline-item pill pill-tag tag-chip"
        data-testid="tag-chip"
      >
        {{ tag }}
        <button
          type="button"
          class="btn btn-link p-0 ms-1"
          :aria-label="$t('operations.removeTag', { tag })"
          @click="remove(tag)"
        >
          <AppIcon name="close" />
        </button>
      </li>
    </ul>
    <input
      :id="id"
      ref="input"
      v-model="draft"
      type="text"
      class="form-control"
      :list="`${id}-suggestions`"
      :maxlength="FIELD_LIMITS.TAG"
      :readonly="full"
      autocomplete="off"
      @keydown="onKeydown"
      @blur="add"
    />
    <datalist :id="`${id}-suggestions`">
      <option v-for="tag in available" :key="tag" :value="tag" />
    </datalist>
  </div>
</template>

<style scoped>
.tag-chip {
  display: inline-flex;
  align-items: center;
}
/* components.css's 16px / 1.5 button line would make the pill taller than the
   list's and push its 12px text 2px low. */
.tag-chip .btn {
  font-size: inherit;
  line-height: 1;
}
.tag-chip svg {
  width: 10px;
  height: 10px;
}
</style>
