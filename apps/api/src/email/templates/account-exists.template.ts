import { DEFAULT_LOCALE, type Locale } from '../../common/locale.js';
import { EmailMessage } from '../email-message.js';
import { emailCatalog } from '../i18n/index.js';

/** Sent instead of a sign-up link when someone registers an address that already has an account. */
export function accountExistsEmail(
  to: string,
  signInLink: string,
  locale: Locale = DEFAULT_LOCALE,
): EmailMessage {
  const t = emailCatalog(locale).accountExists;
  return {
    to,
    subject: t.subject,
    html: t.body(signInLink),
  };
}
