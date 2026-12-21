import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { BusinessError } from '../common/filters/business-error.js';
import { DRIZZLE } from '../db/db.constants.js';
import { category, report, reportAccount, reportCategory } from '../db/schema/index.js';
import { AuditService } from '../security/audit.service.js';
import { MemberId, ReportId } from '../security/ids.js';
import { OwnershipService } from '../security/ownership.service.js';
import { ReportDefinitionDto, ReportPreviewDto } from './dto/report-definition.dto.js';
import type { ReportDto } from './dto/report-response.dto.js';
import { definitionOf, type ReportDefinition } from './report-definition.js';

// The definition's columns, with null for every field its display or range
// does not use.
function definitionColumns(dto: ReportPreviewDto) {
  const periodic = dto.display === 'periodic' || dto.display === 'cumulative';
  const breakdown = dto.display === 'breakdown';
  const custom = dto.range === 'custom';
  return {
    measure: dto.measure,
    display: dto.display,
    period: periodic ? dto.period! : null,
    breakdownBy: breakdown ? dto.breakdownBy! : null,
    breakdownLimit: breakdown ? dto.breakdownLimit! : null,
    range: dto.range,
    dateFrom: custom ? dto.dateFrom! : null,
    dateTo: custom ? (dto.dateTo ?? null) : null,
    thirdParty: dto.thirdParty || null,
    tags: dto.tags ?? [],
  };
}

// An unsaved report's definition; its account ids are not checked here:
// resolveScope keeps only the member's reachable accounts.
export function previewDefinition(dto: ReportPreviewDto): ReportDefinition {
  return {
    ...definitionColumns(dto),
    accountIds: dto.accountIds ?? [],
    categoryIds: dto.categoryIds ?? [],
  };
}

function accountsNotFound(): BusinessError {
  return new BusinessError(HttpStatus.BAD_REQUEST, 'account_not_found', 'Account not found.');
}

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

  // The submitted accounts the member can reach; foreign ones are dropped
  // silently, but a selection left with none would save as "every account".
  private async ownedAccountIds(memberId: MemberId, ids: string[]): Promise<string[]> {
    const owned = await this.ownership.filterOwnedAccountIds(ids, memberId);
    if (ids.length > 0 && owned.length === 0) {
      throw accountsNotFound();
    }
    return owned;
  }

  // Categories aren't member-owned, only checked to exist: an unknown one
  // would otherwise fail the link's foreign key.
  private async requireKnownCategoryIds(ids: string[]): Promise<string[]> {
    if (ids.length === 0) {
      return [];
    }
    const rows = await this.db
      .select({ id: category.id })
      .from(category)
      .where(inArray(category.id, ids));
    if (rows.length !== ids.length) {
      throw new BusinessError(HttpStatus.BAD_REQUEST, 'category_not_found', 'Unknown category.');
    }
    return ids;
  }

  async list(memberId: MemberId): Promise<ReportDto[]> {
    const rows = await this.db
      .select()
      .from(report)
      .where(eq(report.memberId, memberId))
      .orderBy(asc(report.title), asc(report.id));

    const accountIds = await this.accountIdsByReport(rows.map((row) => row.id));
    const categoryIds = await this.categoryIdsByReport(rows.map((row) => row.id));
    return rows.map((row) => ({
      ...row,
      accountIds: accountIds.get(row.id) ?? [],
      categoryIds: categoryIds.get(row.id) ?? [],
    }));
  }

  // A saved report's definition; 404 unless the member owns it.
  async definition(memberId: MemberId, id: string): Promise<ReportDefinition> {
    const row = await this.ownership.requireOwnedReport(id as ReportId, memberId);
    const [accountIds, categoryIds] = await Promise.all([
      this.accountIdsByReport([id]),
      this.categoryIdsByReport([id]),
    ]);
    return definitionOf(row, accountIds.get(id) ?? [], categoryIds.get(id) ?? []);
  }

  async create(memberId: MemberId, dto: ReportDefinitionDto): Promise<ReportDto> {
    const accountIds = await this.ownedAccountIds(memberId, dto.accountIds ?? []);
    const categoryIds = await this.requireKnownCategoryIds(dto.categoryIds ?? []);

    const created = await this.db.transaction(async (tx) => {
      await this.ownership.requireBelowQuotaLocked(tx, 'reports', memberId);

      const [row] = await tx
        .insert(report)
        .values({
          memberId,
          title: dto.title,
          homepage: dto.homepage ?? false,
          ...definitionColumns(dto),
        })
        .returning();
      if (accountIds.length > 0) {
        await tx
          .insert(reportAccount)
          .values(accountIds.map((accountId) => ({ reportId: row.id, accountId })));
      }
      if (categoryIds.length > 0) {
        await tx
          .insert(reportCategory)
          .values(categoryIds.map((categoryId) => ({ reportId: row.id, categoryId })));
      }
      return row;
    });

    return { ...created, accountIds, categoryIds };
  }

  // A full replacement: account and category selections included.
  async update(memberId: MemberId, id: string, dto: ReportDefinitionDto): Promise<ReportDto> {
    await this.ownership.requireOwnedReport(id as ReportId, memberId);
    const requestedIds = dto.accountIds ?? [];
    const accountIds = await this.ownership.filterOwnedAccountIds(requestedIds, memberId);
    const categoryIds = await this.requireKnownCategoryIds(dto.categoryIds ?? []);

    return this.db.transaction(async (tx) => {
      // A selection emptied only because every account it named has since
      // been deleted stays narrowed to nothing: dropping those links too
      // would read as "no selection" and widen the report to every account.
      // A new selection matching none of the member's accounts is refused.
      const linkedIds =
        requestedIds.length > 0 && accountIds.length === 0
          ? (
              await tx
                .select({ accountId: reportAccount.accountId })
                .from(reportAccount)
                .where(
                  and(
                    eq(reportAccount.reportId, id),
                    inArray(reportAccount.accountId, requestedIds),
                  ),
                )
            ).map((link) => link.accountId)
          : accountIds;
      if (requestedIds.length > 0 && linkedIds.length === 0) {
        throw accountsNotFound();
      }

      const [row] = await tx
        .update(report)
        .set({
          title: dto.title,
          homepage: dto.homepage ?? false,
          ...definitionColumns(dto),
        })
        .where(eq(report.id, id))
        .returning();

      await tx.delete(reportAccount).where(eq(reportAccount.reportId, id));
      if (linkedIds.length > 0) {
        await tx
          .insert(reportAccount)
          .values(linkedIds.map((accountId) => ({ reportId: id, accountId })));
      }
      await tx.delete(reportCategory).where(eq(reportCategory.reportId, id));
      if (categoryIds.length > 0) {
        await tx
          .insert(reportCategory)
          .values(categoryIds.map((categoryId) => ({ reportId: id, categoryId })));
      }
      return { ...row, accountIds: linkedIds, categoryIds };
    });
  }

  async remove(memberId: MemberId, ip: string, id: string): Promise<void> {
    await this.ownership.requireOwnedReport(id as ReportId, memberId);

    // Its account and category links go with it (on delete cascade).
    await this.db.delete(report).where(eq(report.id, id));
    await this.audit.record('report_deleted', memberId, ip);
  }
}
