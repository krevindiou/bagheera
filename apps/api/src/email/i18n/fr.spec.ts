import fr from './fr.js';

// Mirrors en.spec.ts.
const XSS_PAYLOAD = '<script>alert(1)</script>';
const ESCAPED_PAYLOAD = '&lt;script&gt;alert(1)&lt;/script&gt;';

describe('email/i18n/fr', () => {
  it('escapes the activation link in the registration email', () => {
    expect(fr.registration.body(XSS_PAYLOAD)).toContain(ESCAPED_PAYLOAD);
    expect(fr.registration.body(XSS_PAYLOAD)).not.toContain(XSS_PAYLOAD);
  });

  it('escapes the sign-in link in the account-exists notice', () => {
    expect(fr.accountExists.body(XSS_PAYLOAD)).toContain(ESCAPED_PAYLOAD);
    expect(fr.accountExists.body(XSS_PAYLOAD)).not.toContain(XSS_PAYLOAD);
  });

  it('puts no link in the address-in-use notice', () => {
    expect(fr.addressInUse.body).toContain('appartient déjà à votre compte');
    expect(fr.addressInUse.body).not.toContain('href=');
  });

  it('escapes the new address in the email-changed notice', () => {
    expect(fr.emailChanged.body(XSS_PAYLOAD)).toContain(ESCAPED_PAYLOAD);
    expect(fr.emailChanged.body(XSS_PAYLOAD)).not.toContain(XSS_PAYLOAD);
  });

  it('escapes the confirmation link in the confirm-email-change email', () => {
    expect(fr.confirmEmailChange.body(XSS_PAYLOAD)).toContain(ESCAPED_PAYLOAD);
    expect(fr.confirmEmailChange.body(XSS_PAYLOAD)).not.toContain(XSS_PAYLOAD);
  });

  it('introduces the plain-text copy of every emailed link in French', () => {
    for (const body of [
      fr.registration.body('https://app.example/fr/activate?key=k'),
      fr.accountExists.body('https://app.example/fr/sign-in'),
      fr.confirmEmailChange.body('https://app.example/fr/confirm-email-change?key=k'),
    ]) {
      expect(body).toContain('Ou copiez ce lien :');
      expect(body).not.toContain('Or copy this link');
    }
  });

  it('escapes every field of the sign-in notice, and puts no link in it', () => {
    const body = fr.signIn.body({ when: XSS_PAYLOAD, passkey: XSS_PAYLOAD, address: XSS_PAYLOAD });
    expect(body).not.toContain(XSS_PAYLOAD);
    expect(body.split(ESCAPED_PAYLOAD)).toHaveLength(4);
    expect(body).not.toContain('href=');
  });

  it('every entry has a non-empty subject', () => {
    for (const entry of Object.values(fr)) {
      expect(entry.subject.length).toBeGreaterThan(0);
    }
  });
});
