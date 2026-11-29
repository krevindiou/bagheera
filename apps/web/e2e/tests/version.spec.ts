import { expect, test } from '../support/fixtures';

test('the page carries the app version', async ({ page }) => {
  await page.goto('/en/sign-in');

  await expect(page.locator('meta[name="version"]')).toHaveAttribute('content', /^\d+\.\d+\.\d+/);
});
