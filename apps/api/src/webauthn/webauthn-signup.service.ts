import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  PublicKeyCredentialCreationOptionsJSON,
  VerifiedRegistrationResponse,
} from '@simplewebauthn/server';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Request } from 'express';
import { BusinessError } from '../common/filters/business-error.js';
import { DRIZZLE } from '../db/db.constants.js';
import { isUniqueViolation } from '../db/pg-errors.js';
import { member, webauthnCredential } from '../db/schema/index.js';
import { AuditService } from '../security/audit.service.js';
import { CryptoService } from '../security/crypto.service.js';
import { storeChallenge, takeChallenge } from '../session/challenge.js';
import { recordSessionClient } from '../session/record-session-client.js';
import { SessionRegistryService } from '../session/session-registry.service.js';
import { SessionRotationService } from '../session/session-rotation.service.js';
import { SingleUseStore } from '../session/single-use-store.js';
import { findMemberByEmail } from '../members/find-member-by-email.js';
import { parseSignupToken } from '../members/signup-token.js';
import { buildRegistrationOptions } from './build-registration-options.js';
import { credentialInsertValues } from './credential-insert-values.js';
import { SignupOptionsDto } from './dto/signup-options.dto.js';
import { VerifyRegistrationDto } from './dto/verify-registration.dto.js';
import { rpConfig } from './rp-config.js';
import { verificationFailureReason } from './verification-failure.js';
import { WebauthnCryptoService } from './webauthn-crypto.service.js';
import { clientIp } from '../common/client-ip.decorator.js';

// One generic error for an invalid/expired key, a registered email and an
// attestation failure alike.
const SIGNUP_FAILED = 'Sign-up link is invalid or has expired.';

function signupFailed(): BusinessError {
  return new BusinessError(HttpStatus.BAD_REQUEST, 'signup_link_invalid', SIGNUP_FAILED);
}

/**
 * Completes sign-up: a registration ceremony against the emailed sign-up
 * token that, only on success, inserts the member and its first passkey
 * together and signs them in. The account exists from that moment on.
 */
@Injectable()
export class WebauthnSignupService {
  private readonly logger = new Logger(WebauthnSignupService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: NodePgDatabase,
    private readonly config: ConfigService,
    private readonly crypto: CryptoService,
    private readonly webauthnCrypto: WebauthnCryptoService,
    private readonly sessionRotation: SessionRotationService,
    private readonly sessionRegistry: SessionRegistryService,
    private readonly audit: AuditService,
    private readonly singleUse: SingleUseStore,
  ) {}

  async generateOptions(
    req: Request,
    dto: SignupOptionsDto,
  ): Promise<PublicKeyCredentialCreationOptionsJSON> {
    const payload = parseSignupToken(this.crypto, dto.key);
    if (!payload) {
      throw signupFailed();
    }

    // Not an enumeration oracle: only the mailbox owner holds the token.
    if (await findMemberByEmail(this.db, payload.email)) {
      throw signupFailed();
    }

    const options = await buildRegistrationOptions(this.webauthnCrypto, this.config, {
      userName: payload.email,
      excludeCredentials: [],
    });

    await storeChallenge(this.singleUse, req, 'pendingSignupChallenge', {
      challenge: options.challenge,
      signupKey: dto.key,
    });
    return options;
  }

  async verify(req: Request, dto: VerifyRegistrationDto): Promise<{ message: string }> {
    const sourceAddress = clientIp(req);
    // Taken before the session id rotates below.
    const pending = await takeChallenge(this.singleUse, req, 'pendingSignupChallenge');
    if (!pending) {
      throw signupFailed();
    }

    // Re-parsed: the token may have expired since options().
    const payload = parseSignupToken(this.crypto, pending.signupKey);
    if (!payload) {
      throw signupFailed();
    }

    const { origin, rpID } = rpConfig(this.config);
    let verification: VerifiedRegistrationResponse;
    try {
      verification = await this.webauthnCrypto.verifyRegistrationResponse({
        response: dto.response,
        expectedChallenge: pending.challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
      });
    } catch (err) {
      this.logger.warn(`Sign-up attestation rejected: ${verificationFailureReason(err)}`);
      throw signupFailed();
    }

    if (!verification.verified || !verification.registrationInfo) {
      throw signupFailed();
    }

    let signedUp: { id: string; sessionEpoch: number };
    try {
      signedUp = await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(member)
          .values({
            email: payload.email,
            country: payload.country,
            locale: payload.locale,
            timeZone: payload.timeZone ?? null,
            loggedAt: new Date(),
          })
          .returning({ id: member.id, sessionEpoch: member.sessionEpoch });
        await tx
          .insert(webauthnCredential)
          .values(credentialInsertValues(row.id, verification.registrationInfo));
        return row;
      });
    } catch (err) {
      // member_email_unique: another link for the same address completed
      // sign-up first.
      if (isUniqueViolation(err)) {
        throw signupFailed();
      }
      throw err;
    }

    await this.sessionRotation.rotate(req);
    req.session.memberId = signedUp.id;
    req.session.sessionEpoch = signedUp.sessionEpoch;
    recordSessionClient(req);
    await this.sessionRegistry.register(signedUp.id, req.sessionID);
    await this.audit.record('passkey_signup_completed', signedUp.id, sourceAddress);

    return { message: 'ok' };
  }
}
