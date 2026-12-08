import { ConfigService } from '@nestjs/config';
import { DEFAULT_LOCALE, type Locale } from '../common/locale.js';
import { EmailQueueService } from '../email/email-queue.service.js';
import { registrationEmail } from '../email/templates/registration.template.js';
import { CryptoService } from '../security/crypto.service.js';
import { buildSignupToken } from './signup-token.js';

/** Builds a sign-up confirmation link for the given email and enqueues the registration email. */
export async function sendSignupEmail(
  deps: {
    crypto: CryptoService;
    emailQueue: EmailQueueService;
    config: ConfigService;
  },
  email: string,
  country: string,
  locale: Locale = DEFAULT_LOCALE,
  timeZone?: string,
): Promise<void> {
  const token = buildSignupToken(deps.crypto, email, country, locale, timeZone);
  const appUrl = deps.config.getOrThrow<string>('APP_URL');
  const activationLink = `${appUrl}/${locale}/activate?key=${encodeURIComponent(token)}`;
  await deps.emailQueue.enqueue(registrationEmail(email, activationLink, locale));
}
