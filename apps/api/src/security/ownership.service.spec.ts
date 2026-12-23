import { UnauthorizedException } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { vi } from 'vitest';
import type { Executor } from '../db/executor.js';
import type { MemberId } from './ids.js';
import { MEMBER_QUOTAS } from './member-quotas.js';
import { OwnershipService } from './ownership.service.js';

describe('OwnershipService.requireBelowQuotaLocked', () => {
  const memberId = 'm1' as MemberId;

  // The member select's chain, resolving to `rows` at its final `.for()`.
  function setup(rows: unknown[], held: number) {
    const calls: string[] = [];
    const forLock = vi.fn().mockImplementation(() => {
      calls.push('lock');
      return Promise.resolve(rows);
    });
    const tx = {
      select: () => ({ from: () => ({ where: () => ({ for: forLock }) }) }),
    } as unknown as Executor;
    const ownership = new OwnershipService({} as NodePgDatabase);
    const countOwned = vi.spyOn(ownership, 'countOwned').mockImplementation(() => {
      calls.push('count');
      return Promise.resolve(held);
    });
    return { tx, ownership, forLock, countOwned, calls };
  }

  it('locks the member row for update, then counts, and lets a create through below quota', async () => {
    const { tx, ownership, forLock, countOwned, calls } = setup(
      [{ id: memberId }],
      MEMBER_QUOTAS.banks - 1,
    );
    await expect(ownership.requireBelowQuotaLocked(tx, 'banks', memberId)).resolves.toBeUndefined();
    expect(forLock).toHaveBeenCalledWith('update');
    expect(countOwned).toHaveBeenCalledWith('banks', memberId, tx);
    expect(calls).toEqual(['lock', 'count']);
  });

  it('refuses a create once the member holds the quota', async () => {
    const { tx, ownership } = setup([{ id: memberId }], MEMBER_QUOTAS.reports);
    await expect(ownership.requireBelowQuotaLocked(tx, 'reports', memberId)).rejects.toMatchObject({
      response: {
        code: 'quota_exceeded',
        params: { limit: MEMBER_QUOTAS.reports, kind: 'reports' },
      },
    });
  });

  it('treats a missing member as signed out, without counting', async () => {
    const { tx, ownership, countOwned } = setup([], 0);
    await expect(
      ownership.requireBelowQuotaLocked(tx, 'accounts', memberId),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(countOwned).not.toHaveBeenCalled();
  });

  it('refuses a create of several once they would not all fit', async () => {
    const { tx, ownership } = setup([{ id: memberId }], MEMBER_QUOTAS.operations - 1);
    await expect(
      ownership.requireBelowQuotaLocked(tx, 'operations', memberId, 2),
    ).rejects.toMatchObject({ response: { code: 'quota_exceeded' } });
  });
});

describe('OwnershipService.quotaRoomLocked', () => {
  const memberId = 'm1' as MemberId;

  function setup(rows: unknown[], held: number) {
    const forLock = vi.fn().mockResolvedValue(rows);
    const tx = {
      select: () => ({ from: () => ({ where: () => ({ for: forLock }) }) }),
    } as unknown as Executor;
    const ownership = new OwnershipService({} as NodePgDatabase);
    const countOwned = vi.spyOn(ownership, 'countOwned').mockResolvedValue(held);
    return { tx, ownership, forLock, countOwned };
  }

  it('locks the member row, then answers how many more fit', async () => {
    const { tx, ownership, forLock, countOwned } = setup([{ id: memberId }], 10);
    await expect(ownership.quotaRoomLocked(tx, 'operations', memberId)).resolves.toBe(
      MEMBER_QUOTAS.operations - 10,
    );
    expect(forLock).toHaveBeenCalledWith('update');
    expect(countOwned).toHaveBeenCalledWith('operations', memberId, tx);
  });

  it('answers none, not a negative room, past the quota', async () => {
    const { tx, ownership } = setup([{ id: memberId }], MEMBER_QUOTAS.operations + 5);
    await expect(ownership.quotaRoomLocked(tx, 'operations', memberId)).resolves.toBe(0);
  });

  it('treats a missing member as signed out', async () => {
    const { tx, ownership } = setup([], 0);
    await expect(ownership.quotaRoomLocked(tx, 'operations', memberId)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
