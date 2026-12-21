import { Inject, Injectable } from '@nestjs/common';
import { inArray } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { MemberId } from '../security/ids.js';
import { DRIZZLE } from '../db/db.constants.js';
import { report } from '../db/schema/index.js';
import { AuditService } from '../security/audit.service.js';
import { OwnershipService } from '../security/ownership.service.js';

/** Batch delete; foreign or unknown ids are silently dropped. */
@Injectable()
export class ReportBatchService {
  constructor(
    @Inject(DRIZZLE) private readonly db: NodePgDatabase,
    private readonly audit: AuditService,
    private readonly ownership: OwnershipService,
  ) {}

  async batchDelete(
    memberId: MemberId,
    ip: string,
    ids: string[],
  ): Promise<{ deletedCount: number }> {
    const owned = await this.ownership.filterOwnedReportIds(ids, memberId);
    if (owned.length > 0) {
      // Their account and category links go with them (on delete cascade).
      await this.db.delete(report).where(inArray(report.id, owned));
      await this.audit.record('report_batch_deleted', memberId, ip);
    }
    return { deletedCount: owned.length };
  }
}
