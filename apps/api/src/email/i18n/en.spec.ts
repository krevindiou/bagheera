import en from './en.js';

// Pins that every templated body routes its interpolated value through
// safeHtml.
const XSS_PAYLOAD = '<script>alert(1)</script>';
const ESCAPED_PAYLOAD = '&lt;script&gt;alert(1)&lt;/script&gt;';

describe('email/i18n/en', () => {
  it('escapes the activation link in the registration email', () => {
    expect(en.registration.body(XSS_PAYLOAD)).toContain(ESCAPED_PAYLOAD);
    expect(en.registration.body(XSS_PAYLOAD)).not.toContain(XSS_PAYLOAD);
  });

  it('escapes the sign-in link in the account-exists notice', () => {
    expect(en.accountExists.body(XSS_PAYLOAD)).toContain(ESCAPED_PAYLOAD);
    expect(en.accountExists.body(XSS_PAYLOAD)).not.toContain(XSS_PAYLOAD);
  });

  it('introduces the plain-text copy of every emailed link in English', () => {
    for (const body of [
      en.registration.body('https://app.example/en/activate?key=k'),
      en.accountExists.body('https://app.example/en/sign-in'),
      en.confirmEmailChange.body('https://app.example/en/confirm-email-change?key=k'),
    ]) {
      expect(body).toContain('Or copy this link:');
    }
  });

  // Sent instead of a link: nothing in it may let anyone act on the account.
  it('puts no link in the address-in-use notice', () => {
    expect(en.addressInUse.body).toContain('already belongs to your account');
    expect(en.addressInUse.body).not.toContain('href=');
  });

  it('escapes the new address in the email-changed notice', () => {
    expect(en.emailChanged.body(XSS_PAYLOAD)).toContain(ESCAPED_PAYLOAD);
    expect(en.emailChanged.body(XSS_PAYLOAD)).not.toContain(XSS_PAYLOAD);
  });

  it('escapes the confirmation link in the confirm-email-change email', () => {
    expect(en.confirmEmailChange.body(XSS_PAYLOAD)).toContain(ESCAPED_PAYLOAD);
    expect(en.confirmEmailChange.body(XSS_PAYLOAD)).not.toContain(XSS_PAYLOAD);
  });

  it('sends a passkey-removed alert distinct from the passkey-added one', () => {
    expect(en.passkeyRemoved.subject).not.toBe(en.passkeyRegistered.subject);
    expect(en.passkeyRemoved.body).toContain('removed from your Bagheera account');
  });

  it('escapes every field of the sign-in notice, and puts no link in it', () => {
    const body = en.signIn.body({ when: XSS_PAYLOAD, passkey: XSS_PAYLOAD, address: XSS_PAYLOAD });
    expect(body).not.toContain(XSS_PAYLOAD);
    expect(body.split(ESCAPED_PAYLOAD)).toHaveLength(4);
    expect(body).not.toContain('href=');
  });

  it('every entry has a non-empty subject', () => {
    for (const entry of Object.values(en)) {
      expect(entry.subject.length).toBeGreaterThan(0);
    }
  });
});
