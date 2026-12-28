<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { useQueryClient } from '@tanstack/vue-query';
import { apiClient } from '../../api/client';
import BankLogo from '../../components/BankLogo.vue';
import { errorMessage } from '../../api/errorMessage';
import { queryKeys } from '../../api/queryKeys';
import { useAccountsQuery, useBanksQuery } from '../../composables/useReferenceQueries';
import { useToast } from '../../composables/useToast';
import { useConfirm, type ConfirmOptions } from '../../composables/useConfirm';
import { sortAccountsByUsage, sortBanksByUsage } from '../../domain/accounts';
import { formatMoney, formatSignedMoney } from '../../domain/money';
import type { Bank, Account } from './accounts.types';
import BankChoiceForm from './BankChoiceForm.vue';
import CreateAccountForm from './CreateAccountForm.vue';
import EditBankForm from './EditBankForm.vue';
import RowActions from '../../components/RowActions.vue';
import AppIcon from '../../components/AppIcon.vue';
import ListState from '../../components/ListState.vue';

const { push: toast } = useToast();
const { confirm } = useConfirm();
const { t } = useI18n();
const router = useRouter();
const route = useRoute();

const queryClient = useQueryClient();

const { banks, banksQuery } = useBanksQuery();
const { accounts, accountsQuery } = useAccountsQuery();
// Rows pair a bank with its accounts, so the list waits for both queries and
// either one failing leaves it unusable.
const listPending = computed(() => banksQuery.isPending.value || accountsQuery.isPending.value);
const listError = computed(
  () => banksQuery.isLoadingError.value || accountsQuery.isLoadingError.value,
);
// The empty card carries its own New account button: the header one steps aside.
const showsEmptyState = computed(
  () => !listPending.value && !listError.value && banks.value.length === 0,
);

async function reload() {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.banks }),
    queryClient.invalidateQueries({ queryKey: queryKeys.accounts }),
    // Deleting an account changes other accounts' scheduled transfers to it.
    queryClient.invalidateQueries({ queryKey: queryKeys.schedulers.everyAccount }),
  ]);
}

// "New account" starts with a bank-choice step; only once a bank is
// chosen/created does account creation, pre-scoped to it, show.
const creationStep = ref<'closed' | 'bank-choice' | 'account'>('closed');
const chosenBankId = ref<string | null>(null);
const editingBankId = ref<string | null>(null);
const editingAccountId = ref<string | null>(null);

function startCreateAccount() {
  creationStep.value = 'bank-choice';
}

async function onBankChosen(bankId: string) {
  // Reload so a freshly created bank is in `banks` (and thus in the
  // account form's bank dropdown) before pre-selecting it.
  await reload();
  chosenBankId.value = bankId;
  creationStep.value = 'account';
}

function cancelCreateAccount() {
  creationStep.value = 'closed';
  chosenBankId.value = null;
}

// Declared before the deep-link watch below, which runs at once when the
// banks are already cached.
const activeBanks = computed(() =>
  sortBanksByUsage(
    banks.value.filter((bank) => !bank.closed && !bank.deleted),
    accounts.value,
  ),
);

// The dashboard's onboarding tips deep-link here via a `start` query
// param so they land directly in the relevant flow instead of the plain
// accounts list. Runs once, as soon as banks first load.
const startedFromQuery = ref(false);
watch(
  () => banksQuery.data.value,
  (data) => {
    if (startedFromQuery.value || !data) return;
    startedFromQuery.value = true;
    if (route.query.start === 'bank-choice') {
      creationStep.value = 'bank-choice';
    } else if (route.query.start === 'new-account' && activeBanks.value.length > 0) {
      chosenBankId.value = activeBanks.value[0].id;
      creationStep.value = 'account';
    }
    // Once consumed, drop it so reloading or returning to this history
    // entry doesn't reopen the dialog unasked.
    if (route.query.start !== undefined) {
      const rest = { ...route.query };
      delete rest.start;
      void router.replace({ query: rest });
    }
  },
  { immediate: true },
);

const isOpenAccount = (account: Account) => !account.closed && !account.deleted;
function openAccountsOf(bankId: string) {
  return sortAccountsByUsage(
    accounts.value.filter((account) => account.bankId === bankId && isOpenAccount(account)),
  );
}

// What the balance still holds that the bank has not confirmed yet.
const toReconcile = (account: Account) => (account.balance ?? 0) - (account.reconciledBalance ?? 0);

// Closed and deleted ones, kept apart: first the closed accounts of open
// banks, then each closed bank followed by its accounts, in the API's order.
type ClosedRow =
  | { kind: 'account'; item: Account; bank: Bank; removable: boolean }
  | { kind: 'bank'; item: Bank; removable: boolean };
const closedRows = computed<ClosedRow[]>(() => {
  const accountRow =
    (bank: Bank) =>
    (account: Account): ClosedRow => ({
      kind: 'account',
      item: account,
      bank,
      removable: !account.deleted && !bank.deleted,
    });
  return [
    ...activeBanks.value.flatMap((bank) =>
      accounts.value
        .filter((account) => account.bankId === bank.id && !isOpenAccount(account))
        .map(accountRow(bank)),
    ),
    ...banks.value
      .filter((bank) => bank.closed || bank.deleted)
      .flatMap((bank): ClosedRow[] => [
        { kind: 'bank', item: bank, removable: !bank.deleted },
        ...accounts.value.filter((account) => account.bankId === bank.id).map(accountRow(bank)),
      ]),
  ];
});

const bankActions = computed(() => [
  { key: 'edit', label: t('accounts.edit') },
  { key: 'close', label: t('accounts.closeBank') },
  { key: 'delete', label: t('accounts.delete'), danger: true },
]);
const accountActions = computed(() => [
  { key: 'edit', label: t('accounts.edit') },
  { key: 'close', label: t('accounts.closeAccount') },
  { key: 'delete', label: t('accounts.delete'), danger: true },
]);
const deleteOnly = computed(() => [{ key: 'delete', label: t('accounts.delete'), danger: true }]);

function onBankAction(bank: Bank, key: string) {
  if (key === 'edit') startEditBank(bank);
  else if (key === 'close') void closeBank(bank);
  else void deleteBank(bank);
}
function onAccountAction(account: Account, key: string) {
  if (key === 'edit') startEditAccount(account);
  else if (key === 'close') void closeAccount(account);
  else void deleteAccount(account);
}
function onClosedAction(row: ClosedRow) {
  if (row.kind === 'bank') void deleteBank(row.item);
  else void deleteAccount(row.item);
}

// -- Edit bank name --
function startEditBank(bank: Bank) {
  editingBankId.value = bank.id;
}
const editingBank = computed(() => banks.value.find((b) => b.id === editingBankId.value) ?? null);

async function onBankSaved() {
  editingBankId.value = null;
  await reload();
}

// Shared by the four row actions below: confirm, send the request, toast
// the API's error (or the generic one) on failure, else the success toast
// and a reload.
async function confirmAndRun(
  confirmation: ConfirmOptions,
  request: () => Promise<{ error?: unknown; response: Response }>,
  successKey: string,
) {
  if (!(await confirm(confirmation))) return;
  const { error, response } = await request();
  if (!response.ok) {
    toast(errorMessage(error) ?? t('accounts.genericError'), 'error');
    return;
  }
  toast(t(successKey), 'success');
  await reload();
}

async function closeBank(bank: Bank) {
  await confirmAndRun(
    {
      body: t('accounts.confirmCloseBank', { name: bank.name }),
      confirmLabel: t('accounts.closeBank'),
    },
    () => apiClient.POST('/banks/{id}/close', { params: { path: { id: bank.id } } }),
    'accounts.bankClosed',
  );
}

async function deleteBank(bank: Bank) {
  await confirmAndRun(
    {
      body: t('accounts.confirmDeleteBank', { name: bank.name }),
      confirmLabel: t('accounts.delete'),
      danger: true,
    },
    () => apiClient.DELETE('/banks/{id}', { params: { path: { id: bank.id } } }),
    'accounts.bankDeleted',
  );
}

// -- Edit account (reuses the creation form, with bank and currency
// shown read-only, see CreateAccountForm's `mode="edit"`) --
function startEditAccount(account: Account) {
  editingAccountId.value = account.id;
}
const editingAccount = computed(
  () => accounts.value.find((a) => a.id === editingAccountId.value) ?? null,
);

async function onAccountUpdated() {
  editingAccountId.value = null;
  await reload();
}

async function closeAccount(account: Account) {
  await confirmAndRun(
    {
      body: t('accounts.confirmCloseAccount', { name: account.name }),
      confirmLabel: t('accounts.closeAccount'),
    },
    () => apiClient.POST('/accounts/{id}/close', { params: { path: { id: account.id } } }),
    'accounts.accountClosed',
  );
}

async function deleteAccount(account: Account) {
  await confirmAndRun(
    {
      body: t('accounts.confirmDeleteAccount', { name: account.name }),
      confirmLabel: t('accounts.delete'),
      danger: true,
    },
    () => apiClient.DELETE('/accounts/{id}', { params: { path: { id: account.id } } }),
    'accounts.accountDeleted',
  );
}

function onAccountCreated(accountId: string) {
  creationStep.value = 'closed';
  chosenBankId.value = null;
  void router.push({ name: 'operations', params: { accountId } });
}
</script>

<template>
  <div>
    <div class="d-flex justify-content-between align-items-center mb-4">
      <h1 class="mb-0">{{ $t('accounts.title') }}</h1>
      <button
        v-if="creationStep === 'closed' && !showsEmptyState"
        type="button"
        class="btn btn-primary d-inline-flex align-items-center gap-1"
        @click="startCreateAccount"
      >
        <AppIcon name="plus" :size="16" />
        {{ $t('accounts.addAccount') }}
      </button>
    </div>

    <ListState
      :error="listError"
      :loading="listPending"
      :empty="banks.length === 0"
      :empty-text="$t('accounts.empty')"
      empty-icon="card"
      error-testid="accounts-error"
    >
      <template v-if="creationStep === 'closed'" #empty-action>
        <button
          type="button"
          class="btn btn-primary"
          data-testid="empty-add-account"
          @click="startCreateAccount"
        >
          {{ $t('accounts.addAccount') }}
        </button>
      </template>
      <div class="bank-cards">
        <section
          v-for="bank in activeBanks"
          :key="bank.id"
          class="bank-card"
          :aria-labelledby="`bank-${bank.id}`"
          data-testid="bank-row"
        >
          <header class="bank-card-head">
            <span class="bank-card-name">
              <BankLogo :bank="bank" :size="28" />
              <h2 :id="`bank-${bank.id}`" class="bank-card-title">{{ bank.name }}</h2>
            </span>
            <RowActions
              :label="bank.name"
              :actions="bankActions"
              @select="onBankAction(bank, $event)"
            />
          </header>
          <p v-if="openAccountsOf(bank.id).length === 0" class="bank-card-empty">
            {{ $t('accounts.noAccountsForBank') }}
          </p>
          <ul v-else class="account-list">
            <li
              v-for="account in openAccountsOf(bank.id)"
              :key="account.id"
              class="account-row"
              data-testid="account-row"
            >
              <router-link
                :to="{ name: 'operations', params: { accountId: account.id } }"
                class="account-link"
              >
                <span class="account-main">
                  <span class="account-name">{{ account.name }}</span>
                  <span class="account-meta">{{ account.currency }}</span>
                </span>
                <span class="account-figures">
                  <span
                    class="amount account-balance"
                    :class="{ 'text-danger': (account.balance ?? 0) < 0 }"
                    data-testid="account-balance"
                    >{{ formatMoney(account.balance ?? 0, account.currency) }}</span
                  >
                  <span
                    v-if="toReconcile(account) !== 0"
                    class="account-meta"
                    data-testid="account-to-reconcile"
                  >
                    {{
                      $t('accounts.toReconcile', {
                        amount: formatSignedMoney(toReconcile(account), account.currency),
                      })
                    }}
                  </span>
                </span>
              </router-link>
              <RowActions
                :label="account.name"
                :actions="accountActions"
                @select="onAccountAction(account, $event)"
              />
            </li>
          </ul>
        </section>
      </div>

      <details v-if="closedRows.length > 0" class="closed-section" data-testid="accounts-closed">
        <summary class="closed-summary">
          <AppIcon name="chevron" :size="16" class="closed-chevron" />
          {{ $t('accounts.closedSection', { count: closedRows.length }) }}
        </summary>
        <ul class="account-list">
          <li
            v-for="row in closedRows"
            :key="`${row.kind}-${row.item.id}`"
            class="account-row"
            data-testid="closed-row"
          >
            <span class="account-main account-link">
              <router-link
                v-if="row.kind === 'account'"
                :to="{ name: 'operations', params: { accountId: row.item.id } }"
                class="account-name closed-name"
                >{{ row.item.name }}</router-link
              >
              <span v-else class="account-name closed-name">{{ row.item.name }}</span>
              <span class="account-meta">
                {{
                  row.kind === 'account'
                    ? `${row.bank.name} · ${row.item.currency}`
                    : $t('accounts.bankKind')
                }}
              </span>
            </span>
            <span v-if="row.item.deleted" class="pill pill-danger">{{
              $t('accounts.deleted')
            }}</span>
            <span
              v-else-if="row.kind === 'account'"
              class="amount account-balance"
              data-testid="account-balance"
              >{{ formatMoney(row.item.balance ?? 0, row.item.currency) }}</span
            >
            <RowActions
              v-if="row.removable"
              :label="row.item.name"
              :actions="deleteOnly"
              @select="onClosedAction(row)"
            />
          </li>
        </ul>
      </details>
    </ListState>

    <BankChoiceForm
      v-if="creationStep === 'bank-choice'"
      :banks="activeBanks"
      @chosen="onBankChosen"
      @cancel="cancelCreateAccount"
    />
    <CreateAccountForm
      v-else-if="creationStep === 'account' && chosenBankId !== null"
      :banks="activeBanks"
      :bank-id="chosenBankId"
      @created="onAccountCreated"
      @cancel="cancelCreateAccount"
    />

    <CreateAccountForm
      v-if="editingAccount"
      mode="edit"
      :banks="banks"
      :account="editingAccount"
      @updated="onAccountUpdated"
      @cancel="editingAccountId = null"
    />

    <EditBankForm
      v-if="editingBank"
      :bank="editingBank"
      @saved="onBankSaved"
      @cancel="editingBankId = null"
    />
  </div>
</template>

<style scoped>
.bank-cards {
  display: grid;
  gap: var(--space-4);
}
.bank-card {
  padding: var(--space-4) var(--space-5);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
}
.bank-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-2);
}
.bank-card-name {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}
.bank-card-title {
  margin: 0;
  font-size: 17px;
}
.bank-card-empty {
  margin: 0;
  color: var(--text-muted);
}
.account-list {
  margin: 0;
  padding: 0;
  list-style: none;
}
.account-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  border-top: 1px solid var(--border);
  padding: var(--space-1) 0;
}
.account-row:first-child {
  border-top: 0;
}
.account-link {
  flex: 1;
  min-width: 0;
  min-height: 44px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-2);
  border-radius: var(--radius-sm);
  color: var(--text);
  text-decoration: none;
}
a.account-link:hover {
  background: var(--surface-sunk);
}
.account-main,
.account-figures {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.account-figures {
  align-items: flex-end;
  text-align: right;
}
.account-name {
  font-weight: 600;
  color: var(--text);
}
.account-meta {
  color: var(--text-muted);
  font-size: 14px;
}
.account-balance {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.closed-section {
  margin-top: var(--space-6);
}
.closed-summary {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 44px;
  color: var(--text-muted);
  font-weight: 600;
  cursor: pointer;
  list-style: none;
}
.closed-summary::-webkit-details-marker {
  display: none;
}
.closed-chevron {
  transform: rotate(-90deg);
}
.closed-section[open] .closed-chevron {
  transform: none;
}
/* Here .account-link is a column (name over meta), not the open rows' row. */
.closed-section .account-link {
  align-items: flex-start;
  justify-content: center;
  gap: 0;
}
.closed-name {
  text-decoration: none;
}
a.closed-name:hover {
  text-decoration: underline;
}
.closed-section .account-list {
  padding: 0 var(--space-5);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
}
</style>
