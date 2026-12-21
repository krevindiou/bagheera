import { Inject, Injectable } from '@nestjs/common';
import { asc, eq, inArray } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { DRIZZLE } from '../db/db.constants.js';
import { report, reportAccount, reportCategory } from '../db/schema/index.js';
import { AuditService } from '../security/audit.service.js';
import { MemberId, ReportId } from '../security/ids.js';
import { OwnershipService } from '../security/ownership.service.js';

@Injectable()
export class ReportService {
  constructor(
    @Inject(DRIZZLE) private readonly db: NodePgDatabase,
    private readonly ownership: OwnershipService,
    private readonly audit: AuditService,
  ) {}

  private async accountIdsByReport(reportIds: string[]): Promise<Map<string, string[]>> {
    const map = new Map<string, string[]>();
    if (reportIds.length === 0) {
      return map;
    }
    const links = await this.db
      .select({
        reportId: reportAccount.reportId,
        accountId: reportAccount.accountId,
      })
      .from(reportAccount)
      .where(inArray(reportAccount.reportId, reportIds));
    for (const link of links) {
      const list = map.get(link.reportId) ?? [];
      list.push(link.accountId);
      map.set(link.reportId, list);
    }
    return map;
  }

  private async categoryIdsByReport(reportIds: string[]): Promise<Map<string, string[]>> {
    const map = new Map<string, string[]>();
    if (reportIds.length === 0) {
      return map;
    }
    const links = await this.db
      .select({
        reportId: reportCategory.reportId,
        categoryId: reportCategory.categoryId,
      })
      .from(reportCategory)
      .where(inArray(reportCategory.reportId, reportIds));
    for (const link of links) {
      const list = map.get(link.reportId) ?? [];
      list.push(link.categoryId);
      map.set(link.reportId, list);
    }
    return map;
  }

  async list(memberId: MemberId) {
    const rows = await this.db
      .select()
      .from(report)
      .where(eq(report.memberId, memberId))
      .orderBy(asc(report.title));

    const accountIds = await this.accountIdsByReport(rows.map((row) => row.id));
    const categoryIds = await this.categoryIdsByReport(rows.map((row) => row.id));
    return rows.map((row) => ({
      ...row,
      accountIds: accountIds.get(row.id) ?? [],
      categoryIds: categoryIds.get(row.id) ?? [],
    }));
  }

  async remove(memberId: MemberId, ip: string, id: string): Promise<void> {
    await this.ownership.requireOwnedReport(id as ReportId, memberId);

    // Its account and category links go with it (on delete cascade).
    await this.db.delete(report).where(eq(report.id, id));
    await this.audit.record('report_deleted', memberId, ip);
  }
}
