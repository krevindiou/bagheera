<script setup lang="ts">
import { ref, watch } from 'vue';
import { formatAmountInput, parseAmountInput, readPastedAmount } from '../domain/money';

// A decimal amount input behind a currency-symbol add-on. A text input, so
// it takes the locale's decimal comma: the field shows what the member
// types and emits it as a number once it reads as one (parseAmountInput).
// `large` is the operation form's headline amount: centred, unframed and
// underlined in the accent colour, the symbol beside it. Attributes (`id`,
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

// Read once, in the locale: re-reading the cleaned text ("2,500" → "2.500")
// as typed input would take its "." for a French thousands separator.
function onPaste(event: ClipboardEvent) {
  const pasted = readPastedAmount(event);
  if (pasted === undefined) return;
  emitted = pasted;
  text.value = formatAmountInput(emitted);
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
      :style="large ? { width: `${Math.max(text.length, 4)}ch` } : undefined"
      type="text"
      inputmode="decimal"
      autocomplete="off"
      class="form-control"
      :class="{ 'is-invalid': invalid }"
      @input="onInput"
      @paste="onPaste"
    />
  </div>
</template>

<style scoped>
/* The figure is the headline; its currency stays a label. The input is as wide
   as what is typed (in "0" widths, a little wide with commas), so the pair
   sits centred. */
.money-large {
  flex-wrap: nowrap;
  align-items: baseline;
  justify-content: center;
  padding-bottom: var(--space-1);
  border-bottom: 2px solid var(--accent);
}
.money-large:focus-within {
  box-shadow: 0 1px 0 var(--accent);
}
.money-large .form-control {
  flex: none;
  width: auto;
  max-width: 100%;
  padding: var(--space-2) 0;
  font-size: 52px;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
  text-align: center;
  background: none;
  border: none;
  border-radius: 0;
  box-shadow: none;
}
.money-large .form-control.is-invalid {
  color: var(--danger);
  background-image: none;
}
.money-large .input-group-text {
  padding: 0 var(--space-2) 0 0;
  color: var(--text-muted);
  font-size: 28px;
  font-weight: 500;
  background: none;
  border: none;
}
</style>
