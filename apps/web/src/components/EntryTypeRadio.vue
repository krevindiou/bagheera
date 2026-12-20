<script setup lang="ts">
import type { EntryType } from '@bagheera/reference-data';

// The expense/income switch of the operation, scheduler and search forms:
// native radios styled as a segmented control.
// `idPrefix` makes the input ids `<prefix>-debit` / `<prefix>-credit`
// (/ `<prefix>-any`) and is the radios' shared `name`, so they form one
// native group: one Tab stop, arrow keys to switch. The checked radio takes
// focus when the form opens. The legend is visible only when `legend` is
// given (the search panel), otherwise kept for screen readers. `block` makes
// it as wide as its container, the choices sharing it. `anyLabel`
// adds a third, leading "any type" (undefined) choice — only the search
// panel passes it; the operation/scheduler forms omit it and so still
// require debit or credit.
defineProps<{ idPrefix: string; legend?: string; anyLabel?: string; block?: boolean }>();
const type = defineModel<EntryType | undefined>({ required: true });
</script>

<template>
  <fieldset class="mb-3">
    <legend :class="legend ? 'form-label' : 'visually-hidden'">
      {{ legend ?? $t('operations.search.type') }}
    </legend>
    <div class="segmented" :class="{ 'is-block': block }">
      <template v-if="anyLabel">
        <input
          :id="`${idPrefix}-any`"
          v-model="type"
          v-autofocus="type === undefined"
          :name="idPrefix"
          class="segmented-input"
          type="radio"
          :value="undefined"
        />
        <label :for="`${idPrefix}-any`">{{ anyLabel }}</label>
      </template>
      <input
        :id="`${idPrefix}-debit`"
        v-model="type"
        v-autofocus="type === 'debit'"
        :name="idPrefix"
        class="segmented-input"
        type="radio"
        value="debit"
      />
      <label :for="`${idPrefix}-debit`">{{ $t('operations.expense') }}</label>
      <input
        :id="`${idPrefix}-credit`"
        v-model="type"
        v-autofocus="type === 'credit'"
        :name="idPrefix"
        class="segmented-input"
        type="radio"
        value="credit"
      />
      <label :for="`${idPrefix}-credit`">{{ $t('operations.income') }}</label>
    </div>
  </fieldset>
</template>

<style scoped>
.segmented {
  position: relative;
  display: inline-flex;
  padding: 3px;
  background: var(--surface-sunk);
  border-radius: var(--radius-pill);
}
.segmented.is-block {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
}
.is-block label {
  justify-content: center;
}
/* Visually hidden, still focusable: the label is the visible segment. */
.segmented-input {
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
}
.segmented label {
  min-height: 40px;
  display: inline-flex;
  align-items: center;
  padding: 0 var(--space-5);
  border-radius: var(--radius-pill);
  color: var(--text-muted);
  font-weight: 500;
  cursor: pointer;
}
.segmented-input:checked + label {
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 1px 2px rgba(28, 25, 23, 0.12);
}
.segmented-input:focus-visible + label {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
</style>
