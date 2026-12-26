import { normalizeEmail } from '../common/email-address.js';

/** An address (`a@b.c`) or a whole domain (`@b.c`). */
const ENTRY = /^[^@\s]*@[^@\s]+$/;

/**
 * SIGNUP_ALLOWED_EMAILS's entries, comma-separated, normalized like the
 * addresses they are matched against.
 */
export function parseSignupAllowlist(setting = ''): string[] {
  return setting
    .split(',')
    .map(normalizeEmail)
    .filter((entry) => entry !== '');
}

export function invalidSignupAllowlistEntries(setting?: string): string[] {
  return parseSignupAllowlist(setting).filter((entry) => !ENTRY.test(entry));
}

/**
 * Whether `email` may sign up: anyone when SIGNUP_ALLOWED_EMAILS is unset or
 * empty, otherwise only a listed address or one at a listed `@domain` (not
 * its subdomains).
 */
export function signupAllowed(email: string, setting?: string): boolean {
  const entries = parseSignupAllowlist(setting);
  if (entries.length === 0) return true;
  const address = normalizeEmail(email);
  return entries.some((entry) =>
    entry.startsWith('@') ? address.endsWith(entry) : address === entry,
  );
}
