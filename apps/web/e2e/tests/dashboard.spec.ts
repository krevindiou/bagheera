import en from '../../src/i18n/locales/en';
import { formatMoney } from '../../src/domain/money';
import { expect, test } from '../support/fixtures';

test.describe('dashboard', () => {
  test('shows onboarding when the member has no bank yet', async ({ signedInMember }) => {
    const { page } = signedInMember;
    await page.goto('/en/home');
    await expect(page.getByTestId('onboarding-tip')).toContainText(en.dashboard.onboardingNoBank);
  });

  test("reflects the member's real account balance and links the card to its operations", async ({
    accountWithBank,
  }) => {
    const { page, currency, accountId } = accountWithBank;
    await page.goto('/en/home');

    await expect(page.getByTestId('total-balance')).toContainText(
      formatMoney(10_000_000, currency),
    );
    const card = page.getByTestId('overview-account');
    await expect(card).toBeVisible();
    await card.click();
    await expect(page).toHaveURL(new RegExp(`/en/accounts/${accountId}/operations$`));
  });
});
