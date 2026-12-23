<script setup lang="ts">
import { bankInitials } from '../domain/bankLogo';

// A bank's logo, or its initials in a neutral square when it has none. The
// bank's name always sits beside it, so the image is decorative.
withDefaults(defineProps<{ bank: { name: string; logo?: string | null }; size?: number }>(), {
  size: 24,
});
</script>

<template>
  <span
    class="bank-logo"
    :style="{ '--bank-logo-size': `${size}px` }"
    :data-initials="bank.logo ? undefined : bankInitials(bank.name)"
    aria-hidden="true"
    data-testid="bank-logo"
  >
    <img v-if="bank.logo" :src="bank.logo" alt="" />
  </span>
</template>

<style scoped>
.bank-logo {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: var(--bank-logo-size);
  height: var(--bank-logo-size);
  border-radius: 6px;
  background: var(--surface-sunk);
  color: var(--text-muted);
  font-size: calc(var(--bank-logo-size) * 0.42);
  font-weight: 600;
  line-height: 1;
  vertical-align: middle;
  overflow: hidden;
}
.bank-logo::before {
  content: attr(data-initials);
}
.bank-logo img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
</style>
