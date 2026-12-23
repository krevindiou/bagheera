import { Inject, Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import type { Redis as IORedis } from 'ioredis';
import { CLIENT_IP_FALLBACK } from '../common/client-ip.decorator.js';
import { normalizeEmail } from '../common/email-address.js';
import { dailySourceAddress } from '../security/address-group.js';
import { RATE_LIMIT_VALKEY_CLIENT } from '../security/rate-limit-valkey-client.provider.js';
import { SIGNUP_TOKEN_TTL_MS } from './signup-token.js';

/**
 * At most one sign-up email per address in this window. No longer than a
 * link lives, so a request skipped meanwhile still leaves a live link in
 * the mailbox.
 */
export const SIGNUP_MAIL_COOLDOWN_MS = SIGNUP_TOKEN_TTL_MS;

/** Sign-up emails sent across all addresses per UTC day. */
export const SIGNUP_MAIL_DAILY_CAP = 1000;

/**
 * Sign-up emails requested from one source (an IPv4 address, an IPv6 /48)
 * per UTC day, so that one caller cannot spend the day's cap on its own.
 */
export const SIGNUP_MAIL_DAILY_CAP_PER_SOURCE = 10;

// Kept past the day it counts, so a late decrement never lands on a fresh key.
const DAILY_COUNT_TTL_SECONDS = 2 * 24 * 60 * 60;

/**
 * Bounds the mail anonymous sign-up requests can cause, which the per-request
 * budgets alone don't: a caller staying within them could still mail one
 * address every few seconds, forever. Enforced on the worker, after the
 * request has been answered, so it reveals nothing about the address, and a
 * request it drops is dropped silently.
 */
@Injectable()
export class SignupMailThrottle {
  private readonly logger = new Logger(SignupMailThrottle.name);

  constructor(@Inject(RATE_LIMIT_VALKEY_CLIENT) private readonly valkey: IORedis) {}

  /**
   * Runs `send` unless `email` was mailed within the cooldown, or the day's
   * cap of `sourceAddress` or of everyone is spent. A failing `send` gives
   * them all back, so the job's retry can still send.
   */
  async run(email: string, sourceAddress: string, send: () => Promise<void>): Promise<void> {
    const cooldownKey = `rl:signup-mail:cooldown:${createHash('sha256')
      .update(normalizeEmail(email))
      .digest('base64url')}`;
    const claimed = await this.valkey.set(cooldownKey, '1', 'PX', SIGNUP_MAIL_COOLDOWN_MS, 'NX');
    if (claimed !== 'OK') {
      return;
    }

    // Keyed by date, so a counter that somehow misses its expiry is only
    // left behind, never stuck at the cap.
    const day = new Date().toISOString().slice(0, 10);
    // Without a known address every request would share one source, and a
    // few would hold back everyone's: only the cap of everyone applies then.
    const sourceKey =
      sourceAddress === CLIENT_IP_FALLBACK
        ? null
        : `rl:signup-mail:source:${day}:${dailySourceAddress(sourceAddress)}`;
    if (sourceKey && (await this.count(sourceKey)) > SIGNUP_MAIL_DAILY_CAP_PER_SOURCE) {
      await this.valkey.del(cooldownKey);
      return;
    }

    const dailyKey = `rl:signup-mail:day:${day}`;
    const sentToday = await this.count(dailyKey);
    if (sentToday > SIGNUP_MAIL_DAILY_CAP) {
      if (sentToday === SIGNUP_MAIL_DAILY_CAP + 1) {
        this.logger.warn(
          'Daily sign-up email cap reached; dropping sign-up requests until UTC midnight',
        );
      }
      await this.valkey.del(cooldownKey);
      return;
    }

    try {
      await send();
    } catch (err) {
      await Promise.allSettled([
        this.valkey.del(cooldownKey),
        this.valkey.decr(dailyKey),
        ...(sourceKey ? [this.valkey.decr(sourceKey)] : []),
      ]);
      throw err;
    }
  }

  // Counts one more on a daily counter, and answers the new count.
  private async count(key: string): Promise<number> {
    const counted = await this.valkey.incr(key);
    if (counted === 1) {
      await this.valkey.expire(key, DAILY_COUNT_TTL_SECONDS);
    }
    return counted;
  }
}
