<script setup lang="ts">
import { computed } from 'vue';
import type { components } from '../../api/schema';

type Statement = components['schemas']['StatementSummaryDto'];

// Whether the file seems to belong to the account chosen: when it does not,
// importing needs the Member's say-so. Nothing shows for a file that fits.
const props = defineProps<{
  statement: Statement;
  // The account of the Member that the file was imported into before.
  otherAccountName: string | null;
  // Whether the Member accepts importing a file that seems to be another account's.
  accepted?: boolean;
}>();
const emit = defineEmits<{ 'update:accepted': [accepted: boolean] }>();

const mismatch = computed(
  () => props.statement.accountCheck === 'different' || props.statement.accountCheck === 'elsewhere',
);
</script>

<template>
  <section v-if="mismatch" class="mb-4" data-testid="import-statement">
    <div
      class="alert alert-warning"
      role="alert"
      data-testid="import-account-warning"
    >
      <p class="mb-2">
        <template v-if="statement.accountCheck === 'different'">
          {{ $t('operations.import.statement.different') }}
        </template>
        <template v-else>
          {{
            otherAccountName
              ? $t('operations.import.statement.elsewhere', { account: otherAccountName })
              : $t('operations.import.statement.elsewhereUnnamed')
          }}
        </template>
      </p>
      <label class="d-flex align-items-center gap-2 mb-0">
        <input
          type="checkbox"
          :checked="accepted"
          data-testid="import-accept-mismatch"
          @change="emit('update:accepted', ($event.target as HTMLInputElement).checked)"
        />
        {{ $t('operations.import.statement.acceptMismatch') }}
      </label>
    </div>
  </section>
</template>
