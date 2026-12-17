import en from '../../src/i18n/locales/en';
import fr from '../../src/i18n/locales/fr';
import { formatMoney } from '../../src/domain/money';
import { PAYMENT_METHOD_ID } from '../../src/domain/referenceData';
import { alertWithText, confirmDialog, expect, test } from '../support/fixtures';

test.describe('operations CRUD', () => {
  test.beforeEach(async ({ accountWithBank }) => {
    const { page, accountId } = accountWithBank;
    await page.goto(`/en/accounts/${accountId}/operations`);
  });

  test('the debit/credit type toggle changes which payment methods are selectable', async ({
    accountWithBank,
  }) => {
    const { page } = accountWithBank;
    await page
      .getByRole('main')
      .getByRole('button', { name: en.operations.addOperation, exact: true })
      .click();

    const paymentMethodSelect = page.getByLabel(en.operations.paymentMethod, { exact: true });
    // Debit is the form's default type.
    await expect(
      paymentMethodSelect.locator(`option[value="${PAYMENT_METHOD_ID.CREDIT_CARD}"]`),
    ).toHaveCount(1);
    await expect(
      paymentMethodSelect.locator(`option[value="${PAYMENT_METHOD_ID.DEPOSIT}"]`),
    ).toHaveCount(0);

    // The switch's radios are visually hidden behind their segment labels.
    await page.locator('label', { hasText: en.operations.income }).click();
    await expect(
      paymentMethodSelect.locator(`option[value="${PAYMENT_METHOD_ID.CREDIT_CARD}"]`),
    ).toHaveCount(0);
    await expect(
      paymentMethodSelect.locator(`option[value="${PAYMENT_METHOD_ID.DEPOSIT}"]`),
    ).toHaveCount(1);
  });

  test('create, edit, then batch-delete a manual operation', async ({ accountWithBank }) => {
    const { page, currency } = accountWithBank;

    await page
      .getByRole('main')
      .getByRole('button', { name: en.operations.addOperation, exact: true })
      .click();
    await page.getByLabel(en.operations.thirdParty, { exact: true }).fill('Grocery Store');
    await page.getByLabel(en.operations.amount, { exact: true }).fill('42.50');
    await page
      .getByLabel(en.operations.paymentMethod, { exact: true })
      .selectOption(PAYMENT_METHOD_ID.CREDIT_CARD);
    await page.getByRole('button', { name: en.operations.submit, exact: true }).click();
    await expect(alertWithText(page, en.operations.saved)).toBeVisible();

    const row = page.getByTestId('operation-row').filter({ hasText: 'Grocery Store' });
    await expect(row).toContainText(`-${formatMoney(425_000, currency)}`);

    // The row's Edit button now carries a contextual accessible name (e.g.
    // "Edit Grocery Store"), so match on the action, not the full name.
    await row.getByRole('button', { name: en.operations.edit, exact: false }).click();
    await page.getByLabel(en.operations.amount, { exact: true }).fill('55');
    await page.getByRole('button', { name: en.operations.submit, exact: true }).click();
    await expect(alertWithText(page, en.operations.saved)).toBeVisible();
    await expect(row).toContainText(`-${formatMoney(550_000, currency)}`);

    await row.locator('input[type="checkbox"]').check();
    await page.getByTestId('batch-delete').click();
    await confirmDialog(page).getByRole('button', { name: en.common.delete, exact: true }).click();
    await expect(alertWithText(page, en.operations.batch.deleted)).toBeVisible();
    await expect(
      page.getByTestId('operation-row').filter({ hasText: 'Grocery Store' }),
    ).toHaveCount(0);
  });
});

test('records an operation from the home page with the global action', async ({
  accountWithBank,
}) => {
  const { page, currency } = accountWithBank;
  await page.goto('/fr/home');
  const card = page.getByTestId('overview-account');
  const money = (value: number) =>
    new Intl.NumberFormat('fr', { style: 'currency', currency })
      .format(value)
      .replace('-', '\u2212');
  await expect(card).toContainText(money(1000));

  await page.getByTestId('new-operation').click();
  const dialog = page.getByRole('dialog', { name: fr.operations.createTitle });
  // The French decimal comma.
  await dialog.getByLabel(fr.operations.amount, { exact: true }).fill('12,50');
  await dialog.getByLabel(fr.operations.thirdParty, { exact: true }).fill('Boulangerie');
  await dialog
    .getByLabel(fr.operations.paymentMethod, { exact: true })
    .selectOption(PAYMENT_METHOD_ID.CREDIT_CARD);
  await dialog.getByRole('button', { name: fr.operations.submit, exact: true }).click();

  await expect(alertWithText(page, fr.operations.saved)).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(card).toContainText(money(987.5));
});
