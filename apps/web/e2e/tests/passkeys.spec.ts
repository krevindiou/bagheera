import en from '../../src/i18n/locales/en';
import {
  alertWithText,
  confirmDialog,
  expect,
  expectSignedInAs,
  signOut,
  test,
} from '../support/fixtures';
import { addVirtualAuthenticator } from '../support/webauthn';

// The second passkey comes from a second virtual authenticator (a second
// device): the same one would refuse it (CTAP2_ERR_CREDENTIAL_EXCLUDED, as
// a real device does). The step-ups before adding and removing are
// auto-approved (automaticPresenceSimulation).
test('register a second passkey, sign in with it, then remove it', async ({ signedInMember }) => {
  const { page, email } = signedInMember;
  // 'usb': signedInMember already holds the context's one 'internal'.
  const secondAuthenticator = await addVirtualAuthenticator(page, 'usb');

  await page.goto('/en/settings/passkeys');
  await expect(page.getByRole('cell', { name: 'E2E test device', exact: true })).not.toBeVisible();

  await page.getByRole('button', { name: en.settings.passkeys.add, exact: true }).click();
  await expect(alertWithText(page, en.settings.passkeys.added)).toBeVisible();
  // The new passkey's name editor opens by itself (empty: a virtual
  // authenticator has no known AAGUID).
  await page
    .getByRole('textbox', { name: en.settings.passkeys.deviceNameLabel })
    .fill('E2E test device');
  await page.getByRole('button', { name: en.settings.passkeys.save, exact: false }).click();
  await expect(alertWithText(page, en.settings.passkeys.renamed)).toBeVisible();
  await expect(page.getByRole('cell', { name: 'E2E test device', exact: true })).toBeVisible();

  await signOut(page);
  await expect(page).toHaveURL(/\/en\/sign-in$/);

  await page.getByRole('button', { name: en.auth.signIn.passkeySubmit, exact: true }).click();
  await expect(page).toHaveURL(/\/en\/home$/);
  await expectSignedInAs(page, email);

  await page.goto('/en/settings/passkeys');
  // Rename and Remove sit behind the row's "⋯" menu, named after the passkey.
  await page
    .getByRole('button', {
      name: en.common.actionsFor.replace('{name}', 'E2E test device'),
      exact: true,
    })
    .click();
  await page.locator('.row-action').getByText(en.settings.passkeys.remove, { exact: true }).click();
  await confirmDialog(page)
    .getByRole('button', { name: en.settings.passkeys.remove, exact: true })
    .click();
  await expect(alertWithText(page, en.settings.passkeys.removed)).toBeVisible();
  await expect(page.getByRole('cell', { name: 'E2E test device', exact: true })).not.toBeVisible();

  await secondAuthenticator.remove();
});

test('blocks removing the last remaining passkey', async ({ signedInMember }) => {
  const { page } = signedInMember;

  await page.goto('/en/settings/passkeys');
  // The last passkey's menu offers no removal; the hint says why.
  await page
    .getByRole('button', {
      name: en.common.actionsFor.replace('{name}', en.settings.passkeys.unnamed),
      exact: true,
    })
    .click();
  await expect(page.locator('.row-action')).toHaveText([en.settings.passkeys.rename]);
  await expect(page.getByText(en.settings.passkeys.onlyPasskeyHint)).toBeVisible();
});

test('rename the unnamed passkey', async ({ signedInMember }) => {
  const { page } = signedInMember;

  await page.goto('/en/settings/passkeys');
  await page
    .getByRole('button', {
      name: en.common.actionsFor.replace('{name}', en.settings.passkeys.unnamed),
      exact: true,
    })
    .click();
  await page.locator('.row-action').getByText(en.settings.passkeys.rename, { exact: true }).click();
  await page.getByRole('textbox', { name: en.settings.passkeys.deviceNameLabel }).fill('Bitwarden');
  await page.getByRole('button', { name: en.settings.passkeys.save, exact: false }).click();
  await expect(alertWithText(page, en.settings.passkeys.renamed)).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Bitwarden', exact: true })).toBeVisible();
});
