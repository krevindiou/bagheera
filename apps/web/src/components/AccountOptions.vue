<script setup lang="ts">
// The <option>s of an account <select>, one <optgroup> per bank (see
// groupAccountsByBank). Accounts of an unknown bank have no heading, so they
// sit loose rather than under an empty one.
defineProps<{
  groups: { label: string; options: { value: string; label: string }[] }[];
}>();
</script>

<template>
  <template v-for="(group, index) in groups" :key="index">
    <optgroup v-if="group.label" :label="group.label">
      <option v-for="option in group.options" :key="option.value" :value="option.value">
        {{ option.label }}
      </option>
    </optgroup>
    <template v-else>
      <option v-for="option in group.options" :key="option.value" :value="option.value">
        {{ option.label }}
      </option>
    </template>
  </template>
</template>
