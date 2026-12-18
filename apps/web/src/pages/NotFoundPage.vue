<script setup lang="ts">
import EmptyState from '../components/EmptyState.vue';
</script>

<template>
  <div class="not-found">
    <EmptyState
      :title="$t('notFound.title')"
      :text="$t('notFound.text')"
      icon="search"
      data-testid="not-found"
    >
      <router-link :to="{ name: 'home' }" class="btn btn-primary">{{
        $t('notFound.home')
      }}</router-link>
    </EmptyState>
  </div>
</template>

<style scoped>
.not-found {
  max-width: 560px;
  margin: 40px auto;
  padding: 0 16px;
}
</style>
