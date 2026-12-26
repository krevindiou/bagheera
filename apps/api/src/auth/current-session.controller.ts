import { Controller, Get, Inject, UnauthorizedException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { DRIZZLE } from '../db/db.constants.js';
import { effectiveTimeZone } from '../common/member-today.js';
import { member } from '../db/schema/index.js';
import type { MemberId } from '../security/ids.js';
import { CurrentMember } from '../session/current-member.decorator.js';
import { CurrentMemberDto } from './dto/session-response.dto.js';

@Controller('auth')
export class CurrentSessionController {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}

  // Lets the SPA restore its session state after a reload: the httpOnly
  // cookie survives, the in-memory member info doesn't. Also 401s when the
  // session's member row no longer exists.
  @Get('me')
  async me(@CurrentMember() memberId: MemberId): Promise<CurrentMemberDto> {
    const [row] = await this.db
      .select({
        email: member.email,
        country: member.country,
        locale: member.locale,
        timeZone: member.timeZone,
      })
      .from(member)
      .where(eq(member.id, memberId));

    if (!row) {
      throw new UnauthorizedException();
    }

    return {
      email: row.email,
      country: row.country,
      locale: row.locale,
      timeZone: effectiveTimeZone(row.timeZone),
    };
  }
}
