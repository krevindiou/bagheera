import type { Page } from '@playwright/test';
import en from '../../src/i18n/locales/en';
import { formatMoney } from '../../src/domain/money';
import { PAYMENT_METHOD_ID } from '../../src/domain/referenceData';
import { alertWithText, confirmDialog, expect, fetchCsrfToken, test } from '../support/fixtures';

const TAG = 'holiday';

/** One 42.00 debit carrying the tag, through the API: the operation forms are operations.spec.ts's subject. */
async function seedTaggedOperation(page: Page, accountId: string) {
  await page.request.post('/api/operations', {
    headers: { 'x-csrf-token': await fetchCsrfToken(page) },
    data: {
      accountId,
      type: 'debit',
      thirdParty: 'Beach Hotel',
      amount: 42,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
      valueDate: new Date().toISOString().slice(0, 10),
      tags: [TAG],
    },
  });
}

/** Starts from "how much do I spend on", filtered on the tag, and saves. */
async function createSpendingReport(page: Page, title: string, { homepage = false } = {}) {
  await page.goto('/en/reports');
  await page.getByTestId('report-new').click();
  await page
    .getByTestId('question-card')
    .filter({ hasText: en.reports.questions.spending_on.title })
    .click();
  await page.getByLabel(en.reports.reportTitle, { exact: true }).fill(title);
  await page.getByLabel(en.operations.tags, { exact: true }).fill(TAG);
  await page.getByLabel(en.operations.tags, { exact: true }).press('Enter');
  if (homepage) await page.getByLabel(en.reports.homepage, { exact: true }).check();
  await page.getByRole('button', { name: en.operations.submit, exact: true }).click();
  await expect(alertWithText(page, en.reports.saved)).toBeVisible();
  await expect(
    page.getByTestId('report-detail').getByRole('heading', { name: title }),
  ).toBeVisible();
}

test('create a "how much do I spend on" report from a tag, see the preview, save, pin it and find it on the homepage', async ({
  accountWithBank,
}) => {
  const { page, accountId, currency } = accountWithBank;
  const title = 'E2E holidays';
  await seedTaggedOperation(page, accountId);
  const total = formatMoney(420_000, currency);

  await page.goto('/en/reports');
  await expect(page.getByTestId('reports-empty')).toBeVisible();
  await page.getByTestId('report-new').click();
  await page
    .getByTestId('question-card')
    .filter({ hasText: en.reports.questions.spending_on.title })
    .click();
  await expect(page).toHaveURL(/\/en\/reports\/new\?question=spending_on$/);

  await page.getByLabel(en.reports.reportTitle, { exact: true }).fill(title);
  await page.getByLabel(en.operations.tags, { exact: true }).fill(TAG);
  await page.getByLabel(en.operations.tags, { exact: true }).press('Enter');
  // The preview follows the form, before anything is saved.
  await expect(
    page.getByTestId('report-preview').getByTestId('result-figure').first(),
  ).toContainText(total);

  await page.getByLabel(en.reports.homepage, { exact: true }).check();
  await page.getByRole('button', { name: en.operations.submit, exact: true }).click();
  await expect(alertWithText(page, en.reports.saved)).toBeVisible();

  const detail = page.getByTestId('report-detail');
  await expect(detail.getByRole('heading', { name: title })).toBeVisible();
  await expect(detail.getByTestId('result-figure').first()).toContainText(total);
  await expect(page.getByTestId('report-item').filter({ hasText: title })).toContainText(
    en.reports.onHome,
  );
  await expect(detail.getByText('Beach Hotel')).toBeVisible();

  await page.goto('/en/home');
  const card = page.getByTestId('homepage-report').filter({ hasText: title });
  await expect(card).toContainText(total);
  await card.getByRole('link', { name: title }).click();
  await expect(page).toHaveURL(/\/en\/reports\?report=/);
});

test("change a report's display from per period to total", async ({ accountWithBank }) => {
  const { page, accountId, currency } = accountWithBank;
  const title = 'E2E display';
  await seedTaggedOperation(page, accountId);
  await createSpendingReport(page, title);
  const detail = page.getByTestId('report-detail');
  await expect(
    detail.getByTestId('result-figure').filter({ hasText: en.reports.figures.averagePer.year }),
  ).toBeVisible();

  await detail.getByTestId('report-edit').click();
  // The radios sit behind their segment labels.
  await page.locator('label[for="report-display-total"]').click();
  await page.getByRole('button', { name: en.operations.submit, exact: true }).click();
  await expect(alertWithText(page, en.reports.saved)).toBeVisible();

  await expect(detail.getByRole('heading', { name: title })).toBeVisible();
  await expect(
    detail.getByTestId('result-figure').filter({ hasText: en.reports.figures.operations }),
  ).toBeVisible();
  await expect(
    detail.getByTestId('result-figure').filter({ hasText: en.reports.figures.averagePer.year }),
  ).toHaveCount(0);
  await expect(detail.getByTestId('result-figure').first()).toContainText(
    formatMoney(420_000, currency),
  );
});

test('open a report from its address', async ({ accountWithBank }) => {
  const { page, accountId } = accountWithBank;
  await seedTaggedOperation(page, accountId);
  await createSpendingReport(page, 'E2E first report');
  await createSpendingReport(page, 'E2E second report');
  await expect(page).toHaveURL(/\?report=/);
  const address = page.url();

  await page.goto('/en/reports');
  await page.goto(address);
  await expect(
    page.getByTestId('report-detail').getByRole('heading', { name: 'E2E second report' }),
  ).toBeVisible();
  await expect(
    page.getByTestId('report-item').filter({ hasText: 'E2E second report' }),
  ).toHaveAttribute('aria-current', 'true');
});

test('delete a report', async ({ accountWithBank }) => {
  const { page, accountId } = accountWithBank;
  const title = 'E2E to delete';
  await seedTaggedOperation(page, accountId);
  await createSpendingReport(page, title);

  await page.getByTestId('report-delete').click();
  await confirmDialog(page).getByRole('button', { name: en.common.delete, exact: true }).click();
  await expect(alertWithText(page, en.reports.deleted)).toBeVisible();
  await expect(page.getByTestId('report-item').filter({ hasText: title })).toHaveCount(0);
  await expect(page.getByTestId('reports-empty')).toBeVisible();
});
