import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { PAYMENT_METHOD_ID } from '../db/seed-data.js';
import { vi } from 'vitest';
import { BusinessError } from '../common/filters/business-error.js';
import type { Executor } from '../db/executor.js';
import type { AccountId } from '../security/ids.js';
import {
  accountCannotBeChanged,
  amountFields,
  requireFullyActive,
  requireFullyActiveLocked,
  transferAccountIdFor,
  validateTypedRefs,
} from './entry-rules.js';

const active = { closed: false, deleted: false };

describe('requireFullyActive', () => {
  it('accepts an active account in an active bank', () => {
    expect(() => requireFullyActive({ account: active, bank: active })).not.toThrow();
  });

  it.each([
    ['closed account', { account: { closed: true, deleted: false }, bank: active }],
    ['deleted account', { account: { closed: false, deleted: true }, bank: active }],
    ['closed bank', { account: active, bank: { closed: true, deleted: false } }],
    ['deleted bank', { account: active, bank: { closed: false, deleted: true } }],
  ])('rejects a %s', (_name, row) => {
    expect(() => requireFullyActive(row)).toThrow(BusinessError);
    try {
      requireFullyActive(row);
    } catch (err) {
      expect((err as BusinessError).getResponse()).toMatchObject({ code: 'account_not_active' });
    }
  });
});

describe('requireFullyActiveLocked', () => {
  // The locked select's chain, resolving to `rows` at its final `.for()`.
  function txWith(rows: unknown[]) {
    const forLock = vi.fn().mockResolvedValue(rows);
    const tx = {
      select: () => ({
        from: () => ({ innerJoin: () => ({ where: () => ({ for: forLock }) }) }),
      }),
    } as unknown as Executor;
    return { tx, forLock };
  }
  const accountId = 'a1' as AccountId;

  it('locks the account and bank rows for update and returns them when fully active', async () => {
    const row = { account: active, bank: active };
    const { tx, forLock } = txWith([row]);
    await expect(requireFullyActiveLocked(tx, accountId)).resolves.toBe(row);
    expect(forLock).toHaveBeenCalledWith('update');
  });

  it('404s when the account is gone', async () => {
    const { tx } = txWith([]);
    await expect(requireFullyActiveLocked(tx, accountId)).rejects.toMatchObject({
      response: { code: 'account_not_found' },
    });
  });

  it('rejects an account closed or deleted since the pre-check', async () => {
    const { tx } = txWith([{ account: { closed: true, deleted: false }, bank: active }]);
    await expect(requireFullyActiveLocked(tx, accountId)).rejects.toMatchObject({
      response: { code: 'account_not_active' },
    });
  });
});

describe('validateTypedRefs', () => {
  function dbWith(...results: unknown[][]) {
    const where = vi.fn();
    results.forEach((rows) => where.mockResolvedValueOnce(rows));
    return { select: () => ({ from: () => ({ where }) }) } as unknown as NodePgDatabase;
  }

  it('accepts a payment method and category of the entry type', async () => {
    const db = dbWith([{ type: 'debit' }], [{ type: 'debit' }]);
    await expect(validateTypedRefs(db, 'debit', 'pm', 'cat')).resolves.toBeUndefined();
  });

  it('skips the category lookup when there is none', async () => {
    await expect(
      validateTypedRefs(dbWith([{ type: 'credit' }]), 'credit', 'pm'),
    ).resolves.toBeUndefined();
  });

  it('rejects an unknown or wrong-type payment method', async () => {
    await expect(validateTypedRefs(dbWith([]), 'debit', 'pm')).rejects.toThrow(BusinessError);
    await expect(validateTypedRefs(dbWith([{ type: 'credit' }]), 'debit', 'pm')).rejects.toThrow(
      'Invalid payment method',
    );
  });

  it('rejects an unknown or wrong-type category', async () => {
    await expect(
      validateTypedRefs(dbWith([{ type: 'debit' }], [{ type: 'credit' }]), 'debit', 'pm', 'cat'),
    ).rejects.toThrow('Invalid category');
    await expect(
      validateTypedRefs(dbWith([{ type: 'debit' }], []), 'debit', 'pm', 'cat'),
    ).rejects.toThrow('Invalid category');
  });
});

describe('accountCannotBeChanged', () => {
  it('is a 400 BusinessError with the account_cannot_be_changed code', () => {
    const err = accountCannotBeChanged();
    expect(err.getStatus()).toBe(400);
    expect(err.getResponse()).toMatchObject({ code: 'account_cannot_be_changed' });
  });
});

describe('amountFields', () => {
  it('puts the amount on the side matching the type, in minor units', () => {
    expect(amountFields('debit', 1.5)).toEqual({ debit: 15000, credit: null });
    expect(amountFields('credit', 1.5)).toEqual({ debit: null, credit: 15000 });
  });
});

describe('transferAccountIdFor', () => {
  it('keeps the target only for transfer payment methods', () => {
    expect(transferAccountIdFor(PAYMENT_METHOD_ID.TRANSFER_DEBIT, 'acc')).toBe('acc');
    expect(transferAccountIdFor(PAYMENT_METHOD_ID.TRANSFER_DEBIT)).toBeNull();
    expect(transferAccountIdFor(PAYMENT_METHOD_ID.CREDIT_CARD, 'acc')).toBeNull();
  });
});
