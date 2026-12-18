<script setup lang="ts">
// A still of the app beside the public pages' form: decorative, so hidden
// from assistive technology; fixed sample amounts in the page's locale.
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatBalance } from '../domain/money';

const { t } = useI18n();

const rows = computed(() => [
  { name: t('auth.public.preview.checking'), balance: 2_431_2000 },
  { name: t('auth.public.preview.savings'), balance: 8_950_0000 },
  { name: t('auth.public.preview.card'), balance: -312_4500 },
]);
const total = computed(() => rows.value.reduce((sum, row) => sum + row.balance, 0));
// Twelve months of a total, as bar heights in percent.
const bars = [52, 58, 55, 63, 61, 68, 66, 72, 70, 78, 83, 88];
</script>

<template>
  <div class="public-preview" aria-hidden="true">
    <div class="public-preview-head">
      <span>{{ t('auth.public.preview.title') }}</span>
      <span class="public-preview-total">
        <span class="public-preview-label">{{ t('auth.public.preview.total') }}</span>
        {{ formatBalance(total, 'EUR') }}
      </span>
    </div>
    <div class="public-preview-bars">
      <span v-for="(height, index) in bars" :key="index" :style="{ height: `${height}%` }" />
    </div>
    <ul class="public-preview-rows">
      <li v-for="row in rows" :key="row.name" class="public-preview-row">
        <span>{{ row.name }}</span>
        <span :class="{ 'public-preview-negative': row.balance < 0 }">
          {{ formatBalance(row.balance, 'EUR') }}
        </span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.public-preview {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: var(--space-4);
  box-shadow: var(--shadow-float);
  font-size: 14px;
  user-select: none;
}
.public-preview-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-weight: 600;
}
.public-preview-total {
  font-size: 18px;
}
.public-preview-label {
  margin-right: var(--space-2);
  color: var(--text-muted);
  font-size: 13px;
  font-weight: 500;
}
.public-preview-bars {
  display: flex;
  align-items: flex-end;
  gap: 6px;
  height: 72px;
  margin: var(--space-3) 0;
}
.public-preview-bars span {
  flex: 1;
  border-radius: 4px 4px 0 0;
  background: var(--accent);
  opacity: 0.85;
}
.public-preview-rows {
  list-style: none;
  margin: 0;
  padding: 0;
}
.public-preview-row {
  display: flex;
  justify-content: space-between;
  padding: var(--space-2) 0;
  border-top: 1px solid var(--border);
}
.public-preview-negative {
  color: var(--danger);
}
</style>
