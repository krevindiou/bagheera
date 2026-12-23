import { randomUUID } from 'node:crypto';
import en from '../../src/i18n/locales/en';
import { formatMoney } from '../../src/domain/money';
import { alertWithText, confirmDialog, expect, test } from '../support/fixtures';

test('create a bank and an account, then edit the bank and close the account', async ({
  signedInMember,
}) => {
  const { page } = signedInMember;
  const bankName = `E2E bank ${randomUUID().slice(0, 8)}`;
  const renamedBankName = `${bankName} renamed`;
  const accountName = `E2E account ${randomUUID().slice(0, 8)}`;

  await page.goto('/en/accounts');
  await expect(page.getByText(en.accounts.empty)).toBeVisible();

  await page.getByRole('button', { name: en.accounts.addAccount, exact: true }).click();
  await page.getByLabel(en.accounts.bankNameLabel, { exact: true }).fill(bankName);
  await page.getByRole('button', { name: en.accounts.next, exact: true }).click();
  await expect(alertWithText(page, en.accounts.bankSaved)).toBeVisible();

  // Bank-choice submit hands off straight into account creation, pre-scoped
  // to the bank just created.
  await page.getByLabel(en.accounts.accountName, { exact: true }).fill(accountName);
  await page.getByLabel(en.accounts.currency, { exact: true }).selectOption('USD');
  await page.getByLabel(en.accounts.initialBalance, { exact: true }).fill('1000');
  await page.getByRole('button', { name: en.accounts.submit, exact: true }).click();
  await expect(alertWithText(page, en.accounts.accountSaved)).toBeVisible();

  // Account creation redirects straight to its operations page.
  await expect(page).toHaveURL(/\/operations$/);
  await expect(page.getByTestId('account-balance')).toContainText(formatMoney(10_000_000, 'USD'));

  await page.goto('/en/accounts');
  const bankRow = page.getByTestId('bank-row').filter({ hasText: bankName });
  await expect(bankRow.getByText(accountName)).toBeVisible();

  // Every action sits behind the bank's or the account's own menu.
  const menuOf = (name: string) =>
    page.getByRole('button', { name: en.common.actionsFor.replace('{name}', name), exact: true });
  const choose = (label: string) =>
    page.locator('.row-action').getByText(label, { exact: true }).click();

  await menuOf(bankName).click();
  await choose(en.accounts.edit);
  const editBank = page.getByRole('dialog');
  await editBank.getByLabel(en.accounts.bankNameLabel, { exact: true }).fill(renamedBankName);
  await editBank.getByRole('button', { name: en.accounts.submit, exact: true }).click();
  await expect(alertWithText(page, en.accounts.bankSaved)).toBeVisible();
  await expect(page.getByTestId('bank-row').filter({ hasText: renamedBankName })).toBeVisible();

  await menuOf(accountName).click();
  await choose(en.accounts.closeAccount);
  await confirmDialog(page)
    .getByRole('button', { name: en.accounts.closeAccount, exact: true })
    .click();
  await expect(alertWithText(page, en.accounts.accountClosed)).toBeVisible();

  // A closed account moves to the Closed section, collapsed until opened.
  const closed = page.getByTestId('accounts-closed');
  const closedRow = closed.getByTestId('closed-row').filter({ hasText: accountName });
  await expect(closedRow).toBeHidden();
  await closed.locator('summary').click();
  await expect(closedRow).toBeVisible();

  await menuOf(renamedBankName).click();
  await choose(en.accounts.closeBank);
  await confirmDialog(page)
    .getByRole('button', { name: en.accounts.closeBank, exact: true })
    .click();
  await expect(alertWithText(page, en.accounts.bankClosed)).toBeVisible();
  await expect(page.getByTestId('bank-row')).toHaveCount(0);
  await expect(closed.getByText(renamedBankName, { exact: true })).toBeVisible();
});

test('give a bank a logo, then remove it', async ({ signedInMember }) => {
  const { page } = signedInMember;
  const bankName = `E2E logo ${randomUUID().slice(0, 8)}`;
  const onePixelPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==',
    'base64',
  );

  await page.goto('/en/accounts');
  await page.getByRole('button', { name: en.accounts.addAccount, exact: true }).click();
  await page.getByLabel(en.accounts.bankNameLabel, { exact: true }).fill(bankName);
  await page.getByRole('button', { name: en.accounts.next, exact: true }).click();
  await expect(alertWithText(page, en.accounts.bankSaved)).toBeVisible();
  await page.getByLabel(en.accounts.accountName, { exact: true }).fill('E2E logo account');
  await page.getByLabel(en.accounts.currency, { exact: true }).selectOption('USD');
  await page.getByRole('button', { name: en.accounts.submit, exact: true }).click();
  await expect(alertWithText(page, en.accounts.accountSaved)).toBeVisible();
  await page.goto('/en/accounts');

  const bankRow = page.getByTestId('bank-row').filter({ hasText: bankName });
  const editLogo = async (change: () => Promise<void>) => {
    await page
      .getByRole('button', { name: en.common.actionsFor.replace('{name}', bankName), exact: true })
      .click();
    await page.locator('.row-action').getByText(en.accounts.edit, { exact: true }).click();
    const dialog = page.getByRole('dialog');
    await change();
    await dialog.getByRole('button', { name: en.accounts.submit, exact: true }).click();
    await expect(alertWithText(page, en.accounts.bankSaved)).toBeVisible();
  };

  await expect(bankRow.locator('img')).toHaveCount(0);

  await editLogo(() =>
    page.getByRole('dialog').getByLabel(en.accounts.bankLogoLabel).setInputFiles({
      name: 'logo.png',
      mimeType: 'image/png',
      buffer: onePixelPng,
    }),
  );
  await expect(bankRow.locator('img')).toHaveAttribute('src', /^data:image\/(webp|png);base64,/);

  await editLogo(() =>
    page
      .getByRole('dialog')
      .getByRole('button', { name: en.accounts.bankLogoRemove, exact: true })
      .click(),
  );
  await expect(bankRow.locator('img')).toHaveCount(0);
});
