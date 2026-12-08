import { DEFAULT_LOCALE, type Locale } from '../../common/locale.js';
import { EmailMessage } from '../email-message.js';
import { emailCatalog } from '../i18n/index.js';

/** Notice sent to the *previous* address when a member's email changes. */
export function emailChangedEmail(
  previousAddress: string,
  newAddress: string,
  locale: Locale = DEFAULT_LOCALE,
): EmailMessage {
  const t = emailCatalog(locale).emailChanged;
  return {
    to: previousAddress,
    subject: t.subject,
    html: t.body(newAddress),
  };
}
