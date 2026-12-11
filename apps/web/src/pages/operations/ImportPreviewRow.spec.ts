import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { PAYMENT_METHOD_ID } from '../../domain/referenceData';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';
import type { PreviewRow } from './import.types';
import ImportPreviewRow from './ImportPreviewRow.vue';
import type { RowChoices } from './useImportChoices';

const transferRow: PreviewRow = {
  line: 2,
  status: 'skipped',
  valueDate: '2026-03-26',
  type: 'debit',
  amount: 125_000,
  thirdParty: 'Savings',
  sourceLabel: null,
  labelOrigin: 'file',
  paymentMethodId: PAYMENT_METHOD_ID.TRANSFER_DEBIT,
  paymentMethodOrigin: null,
  categoryId: null,
  categoryOrigin: null,
  transferAccountId: 'a2',
  transferAccountOrigin: null,
  reason: null,
  recorded: null,
};

const choices: RowChoices = {
  editorText: () => '',
  labelRemember: () => true,
  isTransfer: () => true,
  shownChoice: () => 'transfer:a2',
  choiceTitle: () => '',
  plainMethodsFor: () => [],
  transferOptions: () => ({ groups: [], outside: { value: 'transfer:external', label: '' } }),
  methodName: () => '',
  pickChoice: () => undefined,
  mirrorAccountName: () => 'Chase — Savings',
  shownCategory: () => '',
  categoriesFor: () => [],
  categoryTitle: () => '',
  allCategories: () => [],
  pickCategory: () => undefined,
  methodPicked: () => false,
  transferPicked: () => false,
  categoryPicked: () => false,
};

function mountRow(row: PreviewRow, willImport: boolean) {
  return mount(ImportPreviewRow, {
    ...withGlobalPlugins(),
    props: {
      row,
      currency: 'EUR',
      choices,
      included: willImport,
      willImport,
      reconciles: false,
      editing: false,
    },
  });
}

describe('ImportPreviewRow', () => {
  it('names the other account of a transfer only when the row will be imported', () => {
    const mirror = '[data-testid="import-transfer-mirror"]';

    expect(mountRow(transferRow, true).find(mirror).text()).toContain('Chase — Savings');
    expect(mountRow(transferRow, false).find(mirror).exists()).toBe(false);
  });

  it('leaves empty what the row does not give', () => {
    const wrapper = mountRow(
      { ...transferRow, valueDate: null, amount: null, paymentMethodId: null },
      false,
    );

    expect(wrapper.find('td.import-date-cell').text()).toBe('');
    expect(wrapper.find('td.import-amount-cell').text()).toBe('');
    expect(wrapper.find('[data-testid="import-row-payment-method"]').exists()).toBe(false);
  });
});
