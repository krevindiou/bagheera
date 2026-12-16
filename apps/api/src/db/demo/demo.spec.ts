import { parseDemoPasskey } from './demo.js';

const valid = {
  member: { email: 'me@example.com', country: 'FR', locale: 'fr', timeZone: 'Europe/Paris' },
  credentials: [
    {
      credentialId: 'AbC-_123',
      publicKey: 'cHVibGlj',
      transports: ['internal', 'hybrid'],
      deviceName: null,
    },
  ],
};

describe('parseDemoPasskey', () => {
  it('keeps a valid export, without fields it does not know', () => {
    const withExtras = {
      ...valid,
      extra: 1,
      member: { ...valid.member, id: 'x' },
      credentials: [{ ...valid.credentials[0], counter: 7 }],
    };
    expect(parseDemoPasskey(withExtras)).toEqual(valid);
  });

  it('accepts a member without a time zone and a passkey without transports', () => {
    const parsed = parseDemoPasskey({
      member: { ...valid.member, timeZone: null },
      credentials: [{ ...valid.credentials[0], transports: null, deviceName: 'Bitwarden' }],
    });
    expect(parsed.member.timeZone).toBeNull();
    expect(parsed.credentials[0].transports).toBeNull();
  });

  it.each([
    ['nothing', null],
    ['no email', { ...valid, member: { ...valid.member, email: 'nope' } }],
    ['an unknown country', { ...valid, member: { ...valid.member, country: 'XX' } }],
    ['an unknown locale', { ...valid, member: { ...valid.member, locale: 'de' } }],
    ['an unknown time zone', { ...valid, member: { ...valid.member, timeZone: '+01:00' } }],
    ['no passkey', { ...valid, credentials: [] }],
    [
      'a credential id that is not base64url',
      { ...valid, credentials: [{ ...valid.credentials[0], credentialId: 'a/b' }] },
    ],
    [
      'transports that are not strings',
      { ...valid, credentials: [{ ...valid.credentials[0], transports: [1] }] },
    ],
  ])('refuses %s', (_, json) => {
    expect(() => parseDemoPasskey(json)).toThrow(/demo-passkey\.json: invalid/);
  });
});
