import en from '../../src/i18n/locales/en';
import { alertWithText, confirmDialog, expect, test } from '../support/fixtures';

async function createSumReport(page: import('@playwright/test').Page, title: string) {
  await page.goto('/en/reports');
  await page.getByRole('button', { name: en.reports.createTitle, exact: true }).click();
  await page.locator('.new-report-list').getByRole('button', { name: en.reports.sum }).click();
  await page.getByLabel(en.reports.reportTitle, { exact: true }).fill(title);
  await page.getByRole('button', { name: en.operations.submit, exact: true }).click();
  await expect(alertWithText(page, en.reports.saved)).toBeVisible();
  // Shown, and named in the address, once the list holds it.
  await expect(
    page.getByTestId('report-detail').getByRole('heading', { name: title }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\?report=/);
}

test('create a sum report, see it with its figures, rename it, then delete it', async ({
  accountWithBank,
}) => {
  const { page } = accountWithBank;
  const title = 'E2E test report';

  await createSumReport(page, title);
  // The saved report is shown at once, with its question and figures.
  const detail = page.getByTestId('report-detail');
  await expect(detail.getByRole('heading', { name: title })).toBeVisible();
  await expect(detail).toContainText(en.reports.typeHint.sum);
  await expect(page.getByTestId('report-item').filter({ hasText: title })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(page).toHaveURL(/\?report=/);

  await detail.getByTestId('report-edit').click();
  await page.getByLabel(en.reports.reportTitle, { exact: true }).fill(`${title} renamed`);
  await page.getByRole('button', { name: en.operations.submit, exact: true }).click();
  await expect(alertWithText(page, en.reports.saved)).toBeVisible();
  await expect(detail.getByRole('heading', { name: `${title} renamed` })).toBeVisible();

  await detail.getByTestId('report-delete').click();
  await confirmDialog(page).getByRole('button', { name: en.common.delete, exact: true }).click();
  await expect(alertWithText(page, en.reports.deleted)).toBeVisible();
  await expect(page.getByTestId('report-item').filter({ hasText: title })).toHaveCount(0);
});

test('open a report from its address', async ({ accountWithBank }) => {
  const { page } = accountWithBank;
  await createSumReport(page, 'E2E first report');
  await createSumReport(page, 'E2E second report');
  const address = page.url();

  await page.goto('/en/reports');
  await page.goto(address);
  await expect(
    page.getByTestId('report-detail').getByRole('heading', { name: 'E2E second report' }),
  ).toBeVisible();
});
