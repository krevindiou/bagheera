import { DEFAULT_LOCALE, type Locale } from '../../common/locale.js';
import { EmailMessage } from '../email-message.js';
import { emailCatalog } from '../i18n/index.js';

/** Sign-up link email. */
export function registrationEmail(
  to: string,
  activationLink: string,
  locale: Locale = DEFAULT_LOCALE,
): EmailMessage {
  const t = emailCatalog(locale).registration;
  return {
    to,
    subject: t.subject,
    html: t.body(activationLink),
  };
}
