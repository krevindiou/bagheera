import en from '../../src/i18n/locales/en';
import { expect, test } from '../support/fixtures';

test.describe('navigation', () => {
  test('moves between destinations from the top bar', async ({ signedInMember }) => {
    const { page } = signedInMember;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/en/home');

    const nav = page.locator('.top-bar').getByRole('navigation', { name: en.nav.label });
    await nav.getByRole('link', { name: en.nav.reports }).click();
    await expect(page).toHaveURL(/\/en\/reports$/);
    await expect(nav.getByRole('link', { name: en.nav.reports })).toHaveAttribute(
      'aria-current',
      'page',
    );

    // No account yet: Operations leads to Accounts, to open one.
    await nav.getByRole('link', { name: en.nav.operations }).click();
    await expect(page).toHaveURL(/\/en\/accounts$/);
  });

  test('opens the last account from Operations', async ({ accountWithBank }) => {
    const { page, accountId } = accountWithBank;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/en/accounts/${accountId}/operations`);
    await page.goto('/en/home');

    const nav = page.locator('.top-bar').getByRole('navigation', { name: en.nav.label });
    const operations = nav.getByRole('link', { name: en.nav.operations });
    await operations.click();

    await expect(page).toHaveURL(new RegExp(`/en/accounts/${accountId}/operations$`));
    await expect(operations).toHaveAttribute('aria-current', 'page');
  });

  test('reaches Accounts from the avatar menu', async ({ signedInMember }) => {
    const { page } = signedInMember;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/en/home');

    await page.getByRole('button', { name: en.home.accountMenu }).click();
    await page.getByRole('link', { name: en.nav.accounts }).click();

    await expect(page).toHaveURL(/\/en\/accounts$/);
  });

  test('reaches settings from the avatar menu', async ({ signedInMember }) => {
    const { page } = signedInMember;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/en/home');

    await page.getByRole('button', { name: en.home.accountMenu }).click();
    await page.getByRole('link', { name: en.nav.settings }).click();

    await expect(page).toHaveURL(/\/en\/settings\/profile$/);
  });

  test('uses the tab bar on a phone', async ({ signedInMember }) => {
    const { page } = signedInMember;
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/en/home');

    await expect(page.locator('.top-bar nav')).toBeHidden();
    const tabs = page.locator('.tab-bar');
    await expect(tabs).toBeVisible();
    await expect(page.locator('.top-bar-title')).toHaveText(en.dashboard.title);

    await tabs.getByRole('link', { name: en.nav.reports }).click();

    await expect(page).toHaveURL(/\/en\/reports$/);
    await expect(page.locator('.top-bar-title')).toHaveText(en.reports.title);
  });
});

test.describe('theme', () => {
  test('follows the system, then keeps the theme picked in the account menu', async ({
    signedInMember,
  }) => {
    const { page } = signedInMember;
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/en/home');
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'dark');

    await page.getByRole('button', { name: en.home.accountMenu }).click();
    await page
      .getByRole('listbox', { name: en.theme.label })
      .getByRole('option', { name: en.theme.light })
      .click();
    await expect(html).toHaveAttribute('data-theme', 'light');

    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'light');
  });
});
