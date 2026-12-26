import { invalidSignupAllowlistEntries, signupAllowed } from './signup-allowlist.js';

describe('signupAllowed', () => {
  it('lets anyone sign up when the setting is unset or empty', () => {
    for (const setting of [undefined, '', ' , ']) {
      expect(signupAllowed('stranger@example.test', setting)).toBe(true);
    }
  });

  it('lets a listed address sign up, whatever its case and spacing', () => {
    const setting = ' Mum@Example.test , dad@example.test';
    expect(signupAllowed('mum@example.test', setting)).toBe(true);
    expect(signupAllowed(' DAD@example.TEST', setting)).toBe(true);
    expect(signupAllowed('stranger@example.test', setting)).toBe(false);
  });

  it('lets any address at a listed domain sign up, not its subdomains or look-alikes', () => {
    const setting = '@family.test';
    expect(signupAllowed('anyone@Family.test', setting)).toBe(true);
    expect(signupAllowed('anyone@sub.family.test', setting)).toBe(false);
    expect(signupAllowed('anyone@myfamily.test', setting)).toBe(false);
  });
});

describe('invalidSignupAllowlistEntries', () => {
  it('accepts addresses and @domains, and returns anything else', () => {
    expect(invalidSignupAllowlistEntries(undefined)).toEqual([]);
    expect(invalidSignupAllowlistEntries('a@b.test, @c.test')).toEqual([]);
    expect(invalidSignupAllowlistEntries('family.test, a@b@c, @, a b@c.test')).toEqual([
      'family.test',
      'a@b@c',
      '@',
      'a b@c.test',
    ]);
  });
});
