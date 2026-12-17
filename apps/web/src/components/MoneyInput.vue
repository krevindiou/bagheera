<script setup lang="ts">
import { ref, watch } from 'vue';
import { formatAmountInput, onAmountPaste, parseAmountInput } from '../domain/money';

// A decimal amount input behind a currency-symbol add-on. A text input, so
// it takes the locale's decimal comma: the field shows what the member
// types and emits it as a number once it reads as one (parseAmountInput).
// `large` is the operation form's headline amount. Attributes (`id`,
// validation handlers) land on the <input>, not the wrapping group.
defineOptions({ inheritAttrs: false });
defineProps<{ symbol: string; invalid?: boolean; large?: boolean }>();
const amount = defineModel<number | string | undefined>();

const text = ref(formatAmountInput(amount.value));
// What this input last emitted: a model change that isn't it came from
// outside (a reset, an edit form's values) and replaces the text.
let emitted = amount.value;
watch(amount, (value) => {
  if (value !== emitted) {
    emitted = value;
    text.value = formatAmountInput(value);
  }
});

function onInput(event: Event) {
  text.value = (event.target as HTMLInputElement).value;
  emitted = parseAmountInput(text.value);
  amount.value = emitted;
}

const input = ref<HTMLInputElement | null>(null);
defineExpose({ focus: () => input.value?.focus() });
</script>

<template>
  <div class="input-group" :class="{ 'money-large': large }">
    <span class="input-group-text">{{ symbol }}</span>
    <input
      v-bind="$attrs"
      ref="input"
      :value="text"
      type="text"
      inputmode="decimal"
      autocomplete="off"
      class="form-control"
      :class="{ 'is-invalid': invalid }"
      @input="onInput"
      @paste="onAmountPaste"
    />
  </div>
</template>

<style scoped>
/* The figure is the headline; its currency stays a label. */
.money-large .form-control {
  font-size: 32px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.money-large .input-group-text {
  color: var(--text-muted);
  font-size: 17px;
  font-weight: 500;
}
.money-large .form-control {
  padding-block: var(--space-2);
}
</style>
