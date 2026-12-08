import { authenticatorName } from './authenticator-names.js';

describe('authenticatorName', () => {
  it('names a known passkey manager', () => {
    expect(authenticatorName('d548826e-79b4-db40-a3d8-11116f7e8349')).toBe('Bitwarden');
  });

  it.each(['00000000-0000-0000-0000-000000000000', 'constructor', ''])(
    'leaves %j unnamed',
    (aaguid) => {
      expect(authenticatorName(aaguid)).toBeNull();
    },
  );
});
