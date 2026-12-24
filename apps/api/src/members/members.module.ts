import { Module } from '@nestjs/common';
import { SessionModule } from '../session/session.module.js';
import { MemberDeletionService } from './member-deletion.service.js';
import { ProfileController } from './profile.controller.js';
import { ProfileService } from './profile.service.js';
import { RegistrationController } from './registration.controller.js';
import { RegistrationService } from './registration.service.js';
import { SignupMailThrottle } from './signup-mail-throttle.js';
import { SignupRequestService } from './signup-request.service.js';

@Module({
  imports: [SessionModule],
  controllers: [RegistrationController, ProfileController],
  providers: [
    RegistrationService,
    ProfileService,
    MemberDeletionService,
    SignupRequestService,
    SignupMailThrottle,
  ],
  exports: [RegistrationService, ProfileService, SignupRequestService],
})
export class MembersModule {}
