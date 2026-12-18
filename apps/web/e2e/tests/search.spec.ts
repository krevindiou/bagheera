import en from '../../src/i18n/locales/en';
import { PAYMENT_METHOD_ID } from '../../src/domain/referenceData';
import { expect, fetchCsrfToken, test } from '../support/fixtures';

test('filtering operations by third-party text narrows the list, and clearing restores it', async ({
  accountWithBank,
}) => {
  const { page, accountId } = accountWithBank;

  for (const thirdParty of ['Coffee Shop', 'Electronics Store']) {
    await page.request.post('/api/operations', {
      headers: { 'x-csrf-token': await fetchCsrfToken(page) },
      data: {
        accountId,
        type: 'debit',
        thirdParty,
        amount: 10,
        paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
        valueDate: new Date().toISOString().slice(0, 10),
        notes: '',
        reconciled: false,
      },
    });
  }

  await page.goto(`/en/accounts/${accountId}/operations`);
  await expect(page.getByTestId('operation-row').filter({ hasText: 'Coffee Shop' })).toBeVisible();
  await expect(
    page.getByTestId('operation-row').filter({ hasText: 'Electronics Store' }),
  ).toBeVisible();

  await page.getByTestId('more-filters').click();
  const searchDialog = page.getByTestId('search-form');
  await page.getByLabel(en.operations.thirdParty, { exact: true }).fill('Coffee');
  // Scoped to the dialog: its submit shares the toggle button's label.
  await searchDialog
    .getByRole('button', { name: en.operations.search.submit, exact: true })
    .click();

  await expect(page.getByTestId('operation-row').filter({ hasText: 'Coffee Shop' })).toBeVisible();
  await expect(
    page.getByTestId('operation-row').filter({ hasText: 'Electronics Store' }),
  ).toHaveCount(0);

  await page.getByTestId('more-filters').click();
  await searchDialog.getByRole('button', { name: en.operations.search.clear, exact: true }).click();
  await expect(
    page.getByTestId('operation-row').filter({ hasText: 'Electronics Store' }),
  ).toBeVisible();
});

test('filters from the bar and removes the filter by its chip', async ({ accountWithBank }) => {
  const { page, accountId } = accountWithBank;
  for (const thirdParty of ['Bakery', 'Garage']) {
    await page.request.post('/api/operations', {
      headers: { 'x-csrf-token': await fetchCsrfToken(page) },
      data: {
        accountId,
        type: 'debit',
        thirdParty,
        amount: 10,
        paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
        valueDate: new Date().toISOString().slice(0, 10),
        notes: '',
        reconciled: false,
      },
    });
  }
  await page.goto(`/en/accounts/${accountId}/operations`);
  const rows = page.getByTestId('operation-row');
  await expect(rows.filter({ hasText: 'Garage' })).toBeVisible();

  await page.getByLabel(en.operations.filters.text, { exact: true }).fill('Bakery');
  await page.getByLabel(en.operations.filters.text, { exact: true }).press('Enter');
  await expect(rows.filter({ hasText: 'Garage' })).toHaveCount(0);
  await expect(rows.filter({ hasText: 'Bakery' })).toBeVisible();

  await page.getByTestId('filter-chip').click();
  await expect(rows.filter({ hasText: 'Garage' })).toBeVisible();
  await expect(page.getByTestId('filter-chip')).toHaveCount(0);
});
