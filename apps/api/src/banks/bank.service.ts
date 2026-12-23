import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { BusinessError } from '../common/filters/business-error.js';
import { DRIZZLE } from '../db/db.constants.js';
import { bank } from '../db/schema/index.js';
import { TransferService } from '../operations/transfer.service.js';
import { AuditService } from '../security/audit.service.js';
import { MemberId, BankId } from '../security/ids.js';
import { OwnershipService } from '../security/ownership.service.js';
import { ChooseBankDto } from './dto/choose-bank.dto.js';
import { UpdateBankDto } from './dto/update-bank.dto.js';
import { ChooseBankResponseDto } from './dto/bank-response.dto.js';

export type ChooseBankResult = ChooseBankResponseDto;

function bankNotActive(): BusinessError {
  return new BusinessError(
    HttpStatus.UNPROCESSABLE_ENTITY,
    'bank_not_active',
    'Bank is not active.',
  );
}

@Injectable()
export class BankService {
  constructor(
    @Inject(DRIZZLE) private readonly db: NodePgDatabase,
    private readonly transfers: TransferService,
    private readonly audit: AuditService,
    private readonly ownership: OwnershipService,
  ) {}

  async list(memberId: MemberId) {
    return this.ownership.listOwnedBanks(memberId);
  }

  async choose(memberId: MemberId, dto: ChooseBankDto): Promise<ChooseBankResult> {
    if ((!dto.bankId && !dto.name) || (dto.bankId && dto.name)) {
      throw new BusinessError(HttpStatus.BAD_REQUEST, 'bank_required', 'You must select a bank.');
    }

    if (dto.bankId) {
      const row = await this.ownership.requireOwnedBank(dto.bankId as BankId, memberId);
      if (row.closed || row.deleted) {
        throw bankNotActive();
      }
      return { id: row.id, name: row.name, created: false };
    }

    const created = await this.db.transaction(async (tx) => {
      await this.ownership.requireBelowQuotaLocked(tx, 'banks', memberId);

      const [created] = await tx.insert(bank).values({ memberId, name: dto.name! }).returning();
      return created;
    });

    return { id: created.id, name: created.name, created: true };
  }

  async update(memberId: MemberId, id: string, dto: UpdateBankDto): Promise<void> {
    const row = await this.ownership.requireOwnedBank(id as BankId, memberId);
    if (row.closed || row.deleted) {
      throw bankNotActive();
    }
    await this.db
      .update(bank)
      .set({ name: dto.name, ...(dto.logo !== undefined && { logo: dto.logo }) })
      .where(eq(bank.id, id));
  }

  async close(memberId: MemberId, ip: string, id: string): Promise<void> {
    const row = await this.ownership.requireOwnedBank(id as BankId, memberId);
    if (row.closed || row.deleted) {
      throw bankNotActive();
    }
    await this.db.update(bank).set({ closed: true }).where(eq(bank.id, id));
    await this.audit.record('bank_closed', memberId, ip);
  }

  async remove(memberId: MemberId, ip: string, id: string): Promise<void> {
    const row = await this.ownership.requireOwnedBank(id as BankId, memberId);
    if (row.deleted) {
      throw new BusinessError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'bank_already_deleted',
        'Bank is already deleted.',
      );
    }
    await this.db.transaction(async (tx) => {
      await tx.update(bank).set({ deleted: true }).where(eq(bank.id, id));
      // Other accounts' transfer references pointing at any of this bank's
      // accounts convert to the External placeholder, irreversibly.
      await this.transfers.convertBankReferencesToExternal(tx, id);
    });
    await this.audit.record('bank_deleted', memberId, ip);
  }
}
