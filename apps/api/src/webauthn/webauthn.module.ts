import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { SessionModule } from '../session/session.module.js';
import { WebauthnAssertionService } from './webauthn-assertion.service.js';
import { WebauthnAuthenticationController } from './webauthn-authentication.controller.js';
import { WebauthnAuthenticationService } from './webauthn-authentication.service.js';
import { WebauthnCredentialsController } from './webauthn-credentials.controller.js';
import { WebauthnCredentialsService } from './webauthn-credentials.service.js';
import { WebauthnCryptoService } from './webauthn-crypto.service.js';
import { WebauthnRegistrationController } from './webauthn-registration.controller.js';
import { WebauthnRegistrationService } from './webauthn-registration.service.js';
import { WebauthnSignupController } from './webauthn-signup.controller.js';
import { WebauthnSignupService } from './webauthn-signup.service.js';
import { WebauthnStepUpController } from './webauthn-step-up.controller.js';
import { WebauthnStepUpService } from './webauthn-step-up.service.js';

@Module({
  imports: [SessionModule, AuthModule],
  controllers: [
    WebauthnRegistrationController,
    WebauthnAuthenticationController,
    WebauthnCredentialsController,
    WebauthnSignupController,
    WebauthnStepUpController,
  ],
  providers: [
    WebauthnCryptoService,
    WebauthnAssertionService,
    WebauthnRegistrationService,
    WebauthnAuthenticationService,
    WebauthnCredentialsService,
    WebauthnSignupService,
    WebauthnStepUpService,
  ],
  exports: [WebauthnCryptoService],
})
export class WebauthnModule {}
