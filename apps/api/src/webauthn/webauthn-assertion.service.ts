import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AuthenticationResponseJSON,
  VerifiedAuthenticationResponse,
} from '@simplewebauthn/server';
import { eq } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { DRIZZLE } from '../db/db.constants.js';
import { webauthnCredential } from '../db/schema/index.js';
import { rpConfig } from './rp-config.js';
import { verificationFailureReason } from './verification-failure.js';
import { WebauthnCryptoService } from './webauthn-crypto.service.js';

const BASE64URL = /^[A-Za-z0-9_-]+$/;

export type WebauthnCredentialRow = typeof webauthnCredential.$inferSelect;

export interface VerifiedAssertion {
  verified: true;
  newCounter: number;
  backedUp: boolean;
}

export type AssertionVerification = VerifiedAssertion | { verified: false };

/**
 * The assertion check shared by sign-in and step-up. Split into steps so
 * each caller can apply its own policy (ownership, audit, member lookup)
 * between them, before anything is written.
 */
@Injectable()
export class WebauthnAssertionService {
  private readonly logger = new Logger(WebauthnAssertionService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: NodePgDatabase,
    private readonly config: ConfigService,
    private readonly crypto: WebauthnCryptoService,
  ) {}

  // The id comes straight from the client; a malformed one (a NUL byte
  // would make Postgres throw) is an unknown credential, not a fault.
  async findCredential(credentialId: string): Promise<WebauthnCredentialRow | undefined> {
    if (typeof credentialId !== 'string' || !BASE64URL.test(credentialId)) return undefined;
    const [row] = await this.db
      .select()
      .from(webauthnCredential)
      .where(eq(webauthnCredential.credentialId, credentialId));
    return row;
  }

  // A throw from the library (malformed response, wrong challenge/origin)
  // counts as a failed verification, same as `verified: false`; it is logged
  // so a misconfigured RP_ID/RP_ORIGIN can be told apart from a bad client.
  async verify(
    credential: WebauthnCredentialRow,
    response: AuthenticationResponseJSON,
    expectedChallenge: string,
  ): Promise<AssertionVerification> {
    let verification: VerifiedAuthenticationResponse;
    try {
      const { origin, rpID } = rpConfig(this.config);
      verification = await this.crypto.verifyAuthenticationResponse({
        response,
        expectedChallenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        credential: {
          id: credential.credentialId,
          publicKey: Buffer.from(credential.publicKey, 'base64'),
          counter: credential.counter,
          transports: credential.transports ?? undefined,
        },
      });
    } catch (err) {
      this.logger.warn(`Passkey assertion rejected: ${verificationFailureReason(err)}`);
      return { verified: false };
    }
    return verification.verified
      ? {
          verified: true,
          newCounter: verification.authenticationInfo.newCounter,
          backedUp: verification.authenticationInfo.credentialBackedUp,
        }
      : { verified: false };
  }

  // False when the credential was removed since findCredential(): the
  // caller must then treat the assertion as failed.
  async recordUse(
    credential: WebauthnCredentialRow,
    { newCounter, backedUp }: VerifiedAssertion,
  ): Promise<boolean> {
    const rows = await this.db
      .update(webauthnCredential)
      .set({ counter: newCounter, backedUp, lastUsedAt: new Date() })
      .where(eq(webauthnCredential.id, credential.id))
      .returning({ id: webauthnCredential.id });
    return rows.length > 0;
  }
}
