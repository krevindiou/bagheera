import en from '../../src/i18n/locales/en';
import { expect, test } from '../support/fixtures';

test.describe('navigation', () => {
  test('moves between destinations from the top bar', async ({ signedInMember }) => {
    const { page } = signedInMember;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/en/home');

    const nav = page.locator('.top-bar').getByRole('navigation', { name: en.nav.label });
    const accounts = nav.getByRole('link', { name: en.nav.accounts });
    await accounts.click();

    await expect(page).toHaveURL(/\/en\/accounts$/);
    await expect(accounts).toHaveAttribute('aria-current', 'page');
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
