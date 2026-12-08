import { Module } from '@nestjs/common';
import { SchedulersModule } from '../schedulers/schedulers.module.js';
import { SessionModule } from '../session/session.module.js';
import { CurrentSessionController } from './current-session.controller.js';
import { SchedulerCatchUpService } from './scheduler-catch-up.service.js';
import { SessionsController } from './sessions.controller.js';
import { SessionsService } from './sessions.service.js';
import { SignOutController } from './sign-out.controller.js';
import { SignOutService } from './sign-out.service.js';

@Module({
  imports: [SessionModule, SchedulersModule],
  controllers: [SignOutController, CurrentSessionController, SessionsController],
  providers: [SchedulerCatchUpService, SignOutService, SessionsService],
  exports: [SchedulerCatchUpService],
})
export class AuthModule {}
