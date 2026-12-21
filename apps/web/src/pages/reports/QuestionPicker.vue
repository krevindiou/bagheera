<script setup lang="ts">
import { REPORT_QUESTIONS } from './reportQuestions';

// The starting questions, each a link to a new report built from it (the
// address holds the question, so back and forward work).
</script>

<template>
  <ul class="question-grid">
    <li v-for="question in REPORT_QUESTIONS" :key="question.id">
      <router-link
        :to="{ name: 'reports-new', query: { question: question.id } }"
        class="question-card"
        data-testid="question-card"
      >
        <strong>{{ $t(`reports.questions.${question.id}.title`) }}</strong>
        <span>{{ $t(`reports.questions.${question.id}.hint`) }}</span>
      </router-link>
    </li>
  </ul>
</template>

<style scoped>
.question-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(16rem, 100%), 1fr));
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}
.question-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  height: 100%;
  padding: var(--space-4);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  color: var(--text);
  text-decoration: none;
  text-align: left;
}
.question-card:hover {
  border-color: var(--accent);
}
.question-card span {
  color: var(--text-muted);
  font-size: 14px;
}
</style>
