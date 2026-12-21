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
