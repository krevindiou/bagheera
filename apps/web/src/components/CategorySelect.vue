<script setup lang="ts" generic="T extends string | string[] | undefined">
import { computed, nextTick, ref, useAttrs, useId, watch } from 'vue';
import { categoryLabel, type Category, type CategoryGroup } from '../domain/referenceData';

// The category picker every form shares, single or multiple (generic over
// the v-model). Single renders a combobox (ARIA 1.2 pattern): a text field
// styled as a select that filters a listbox as one types, ↑/↓ move, Enter
// picks, Escape or leaving the field without a pick puts back the chosen
// category's label. `multiple` renders a filter field over a bordered,
// scrollable checkbox list (a second pick on a <select multiple> needs
// Ctrl/Cmd+click, which nothing hints at); a checked category the filter
// hides stays checked. Both filter on the full "Parent > Child" label,
// case and accents ignored, and keep groupCategories' grouping. `id` (and
// every other attribute) lands on the combobox's field or, for the
// checkbox list, on its `role="group"` container, which also derives
// `aria-labelledby` from it to stay named by the caller's FormField label
// (FormField gives that label a matching `${id}-label` id).
defineOptions({ inheritAttrs: false });
const props = defineProps<{
  groups: CategoryGroup[];
  // The flat list `categoryLabel` looks each option's parent up in, for
  // its "Parent > Child" label.
  allCategories: Category[];
  // Label of a leading empty-valued option (a single select's "No
  // category"), always listed whatever is typed; without it, there is
  // none. Ignored when `multiple`.
  emptyLabel?: string;
  multiple?: boolean;
}>();
const model = defineModel<T>();
const attrs = useAttrs();
const uid = useId();

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

interface Option {
  id: string;
  label: string;
  child: boolean;
}
const labelled = computed(() =>
  props.groups.map((group) => ({
    label: group.label,
    options: group.categories.map((c): Option => ({
      id: c.id,
      label: categoryLabel(c, props.allCategories),
      child: group.label !== null && c.parentId !== null,
    })),
  })),
);
function filtered(query: string) {
  const needle = fold(query.trim());
  return labelled.value
    .map((group) => ({
      ...group,
      options: group.options.filter((o) => fold(o.label).includes(needle)),
    }))
    .filter((group) => group.options.length > 0);
}

// Multiple: the checkbox list's filter.
const listFilter = ref('');
const shownGroups = computed(() => filtered(listFilter.value));

// Single: the combobox. `query` is null until the member types, so opening
// lists every category; the field shows the chosen one's label meanwhile.
const field = ref<HTMLInputElement | null>(null);
const listbox = ref<HTMLElement | null>(null);
const open = ref(false);
const query = ref<string | null>(null);
const active = ref(0);
const listboxStyle = ref<Record<string, string>>({});

const chosenLabel = computed(() => {
  if (!model.value) return props.emptyLabel ?? '';
  return labelled.value.flatMap((g) => g.options).find((o) => o.id === model.value)?.label ?? '';
});
const comboGroups = computed(() => filtered(query.value ?? ''));
const emptyOption = computed<Option | null>(() =>
  props.emptyLabel === undefined ? null : { id: '', label: props.emptyLabel, child: false },
);
// What ↑/↓ walk through, in display order.
const flat = computed(() => [
  ...(emptyOption.value ? [emptyOption.value] : []),
  ...comboGroups.value.flatMap((g) => g.options),
]);
const optionId = (index: number) => `${uid}-option-${index}`;
const indexOf = (option: Option) => flat.value.indexOf(option);
const chosenIndex = () =>
  Math.max(
    0,
    flat.value.findIndex((o) => o.id === (model.value ?? '')),
  );

function show() {
  if (open.value || field.value?.disabled) return;
  query.value = null;
  active.value = chosenIndex();
  open.value = true;
  // Typing replaces the label rather than adding to it. In a timeout:
  // WebKit (Safari, every iOS browser) puts the caret where the field was
  // clicked after the focus event, undoing a select() made during it.
  setTimeout(() => field.value?.select());
}
function close() {
  open.value = false;
  query.value = null;
  // Still focused after a pick or Escape: the next keystroke replaces too,
  // once the field shows the chosen label again.
  if (document.activeElement === field.value) void nextTick(() => field.value?.select());
}
function pick(option: Option) {
  // Single mode, so T is a string: widened for the generic SFC's checker.
  (model as { value: unknown }).value = option.id;
  close();
}

function onInput(event: Event) {
  query.value = (event.target as HTMLInputElement).value;
  open.value = true;
  // Typing aims at a category: the first match, never the empty option,
  // so Enter on no match changes nothing (-1: nothing highlighted). An
  // emptied field highlights the chosen one again.
  const firstMatch = emptyOption.value ? 1 : 0;
  if (!query.value.trim()) active.value = chosenIndex();
  else active.value = flat.value.length > firstMatch ? firstMatch : -1;
}
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (!open.value) return show();
    const last = flat.value.length - 1;
    active.value =
      event.key === 'ArrowDown' ? Math.min(last, active.value + 1) : Math.max(0, active.value - 1);
  } else if (event.key === 'Enter' && open.value) {
    // Never submits the form while the list is open.
    event.preventDefault();
    const option = flat.value[active.value];
    if (option) pick(option);
  } else if (event.key === 'Escape' && open.value) {
    // Kept from a dialog around it, which would close on the same key.
    event.stopPropagation();
    close();
  }
}

// Shown and hidden with `hidden`, set while rendering, not v-show, whose
// display change can land after the post-flush watcher below measures it.
// Fixed, so a card's or a cell's `overflow` can't clip the list; it hangs
// below the field, or above it when it wouldn't fit in the visible area,
// or, fitting on neither side, on the roomier one, cut to that room.
// That area is the visual viewport: a phone's keyboard shrinks it without
// resizing the window (iOS, Chrome on Android). Follows the field on
// scroll and resize.
function place() {
  // Only called while the list is open, so both elements are on the page.
  const rect = field.value!.getBoundingClientRect();
  const list = listbox.value!;
  const below = rect.bottom + 2;
  // Its full height, up to 18rem: scrollHeight ignores an earlier cut. The
  // cap lives here only, place() always setting the list's max-height.
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const height = Math.min(list.scrollHeight + list.offsetHeight - list.clientHeight, 18 * rem);
  const visibleTop = window.visualViewport?.offsetTop ?? 0;
  const visibleBottom = visibleTop + (window.visualViewport?.height ?? window.innerHeight);
  const roomBelow = visibleBottom - below;
  const roomAbove = rect.top - 2 - visibleTop;
  const onBelow = height <= roomBelow || roomBelow >= roomAbove;
  const shown = Math.max(0, Math.min(height, onBelow ? roomBelow : roomAbove));
  // Wider than a field near the right edge: aligned on the field's right
  // edge instead, which is on screen, unlike the viewport's (a scroll
  // container's scrollbar can cover it).
  const width = Math.max(rect.width, list.offsetWidth);
  const overflows = rect.left + width > document.documentElement.clientWidth;
  const left = Math.max(0, overflows ? rect.right - width : rect.left);
  listboxStyle.value = {
    top: `${onBelow ? below : rect.top - 2 - shown}px`,
    left: `${left}px`,
    minWidth: `${rect.width}px`,
    maxHeight: `${shown}px`,
  };
}
function onScroll(event: Event) {
  if (event.target !== listbox.value) place();
}
watch(
  open,
  (isOpen, _, onCleanup) => {
    if (!isOpen) return;
    place();
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', place);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    onCleanup(() => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
    });
  },
  { flush: 'post' },
);
watch([active, flat], async () => {
  if (!open.value) return;
  await nextTick();
  place();
  // jsdom has no scrollIntoView.
  document.getElementById(optionId(active.value))?.scrollIntoView?.({ block: 'nearest' });
});
</script>

<template>
  <template v-if="!multiple">
    <input
      ref="field"
      v-bind="attrs"
      type="text"
      class="form-select"
      role="combobox"
      autocomplete="off"
      spellcheck="false"
      aria-autocomplete="list"
      :aria-expanded="open"
      :aria-controls="`${uid}-listbox`"
      :aria-activedescendant="open && flat[active] ? optionId(active) : undefined"
      :value="query ?? chosenLabel"
      @focus="show"
      @click="show"
      @input="onInput"
      @keydown="onKeydown"
      @blur="close"
    />
    <ul
      :id="`${uid}-listbox`"
      ref="listbox"
      :hidden="!open"
      class="category-listbox"
      role="listbox"
      :style="listboxStyle"
      :aria-label="typeof attrs['aria-label'] === 'string' ? attrs['aria-label'] : undefined"
      :aria-labelledby="!attrs['aria-label'] && attrs.id ? `${attrs.id}-label` : undefined"
      @mousedown.prevent
    >
      <!-- mousedown.prevent: a press anywhere in the list leaves the focus
           in the field, so its blur doesn't close the list before a click
           picks. -->
      <li
        v-if="emptyOption"
        :id="optionId(0)"
        role="option"
        data-value=""
        class="category-option"
        :class="{ active: active === 0 }"
        :aria-selected="!model"
        @click="pick(emptyOption)"
      >
        {{ emptyOption.label }}
      </li>
      <li v-for="group in comboGroups" :key="group.label ?? '_'" role="presentation">
        <ul
          role="group"
          class="list-unstyled m-0"
          :aria-labelledby="
            group.label === null ? undefined : `${uid}-group-${group.options[0]!.id}`
          "
        >
          <li
            v-if="group.label !== null"
            :id="`${uid}-group-${group.options[0]!.id}`"
            role="presentation"
            class="category-group-label"
          >
            {{ group.label }}
          </li>
          <li
            v-for="o in group.options"
            :id="optionId(indexOf(o))"
            :key="o.id"
            role="option"
            :data-value="o.id"
            class="category-option"
            :class="{ active: active === indexOf(o), 'category-option-child': o.child }"
            :aria-selected="model === o.id"
            @click="pick(o)"
          >
            {{ o.label }}
          </li>
        </ul>
      </li>
      <!-- Hidden from assistive tech: a listbox holds only options and
           groups. The status below says it instead. -->
      <li v-if="comboGroups.length === 0" class="category-no-match" aria-hidden="true">
        {{ $t('operations.noMatchingCategory') }}
      </li>
    </ul>
    <span class="visually-hidden" role="status">
      {{ open && comboGroups.length === 0 ? $t('operations.noMatchingCategory') : '' }}
    </span>
  </template>
  <template v-else>
    <input
      v-model="listFilter"
      type="search"
      class="form-control form-control-sm mb-1"
      autocomplete="off"
      :aria-label="$t('operations.filterCategories')"
      :placeholder="$t('operations.filterCategories')"
      :aria-controls="attrs.id ? String(attrs.id) : undefined"
      @keydown.enter.prevent
    />
    <div
      v-bind="attrs"
      class="checkbox-list"
      role="group"
      :aria-labelledby="attrs.id ? `${attrs.id}-label` : undefined"
    >
      <template v-for="group in shownGroups" :key="group.label ?? '_'">
        <div v-if="group.label !== null" class="checkbox-list-group-label">{{ group.label }}</div>
        <div
          v-for="o in group.options"
          :key="o.id"
          class="form-check"
          :class="{ 'form-check-child': o.child }"
        >
          <input
            :id="attrs.id ? `${attrs.id}-${o.id}` : undefined"
            v-model="model"
            class="form-check-input"
            type="checkbox"
            :value="o.id"
          />
          <label class="form-check-label" :for="attrs.id ? `${attrs.id}-${o.id}` : undefined">
            {{ o.label }}
          </label>
        </div>
      </template>
    </div>
    <!-- Always there, so a screen reader says it once the list empties; out
         of the list, so theme.css's :first-child/:last-child spacing rules
         still see its rows. -->
    <div role="status" class="text-muted small">
      {{ shownGroups.length === 0 ? $t('operations.noMatchingCategory') : '' }}
    </div>
  </template>
</template>

<style scoped>
.category-listbox {
  position: fixed;
  z-index: 1060;
  /* Its own width wherever it sits, so place() can shift it off the edge. */
  width: max-content;
  max-width: min(20rem, calc(100vw - 1rem));
  margin: 0;
  padding: 4px;
  overflow-y: auto;
  list-style: none;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  box-shadow: var(--shadow-float);
}
.category-option,
.category-group-label,
.category-no-match {
  padding: 0.25rem 0.5rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.category-option {
  border-radius: 4px;
  cursor: pointer;
}
.category-option.active {
  background: var(--ui-secondary-bg);
}
.category-option[aria-selected='true'] {
  font-weight: 600;
}
.category-option-child {
  padding-left: 1.25rem;
}
.category-group-label,
.category-no-match {
  color: var(--text-muted);
  font-size: 0.875em;
}
</style>
