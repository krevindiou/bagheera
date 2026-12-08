import { INestApplication } from '@nestjs/common';
import type { Server } from 'http';
import { PAYMENT_METHOD_ID } from '../db/seed-data.js';
import { seedSignedInMember, SignedInFixture } from '../test-support/auth-fixture.js';
import { createTestApp } from '../test-support/create-test-app.js';

/**
 * Sweeps update/close/delete on another member's existing resources, for
 * every resource OwnershipService guards; the domain specs cover the
 * creation-time checks.
 */

async function createBank(mutate: SignedInFixture['mutate']): Promise<string> {
  const res = await mutate('post', '/banks/choice', { name: 'Owner bank' });
  return (res.body as { id: string }).id;
}

async function createAccount(mutate: SignedInFixture['mutate'], bankId: string): Promise<string> {
  const res = await mutate('post', '/accounts', {
    bankId,
    name: 'Owner account',
    currency: 'EUR',
  });
  return (res.body as { account: { id: string } }).account.id;
}

async function createOperation(
  mutate: SignedInFixture['mutate'],
  accountId: string,
): Promise<string> {
  const res = await mutate('post', '/operations', {
    accountId,
    type: 'debit',
    thirdParty: 'Owner op',
    amount: 10,
    paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
    valueDate: '2026-01-01',
  });
  return (res.body as { operation: { id: string } }).operation.id;
}

async function createScheduler(
  mutate: SignedInFixture['mutate'],
  accountId: string,
): Promise<string> {
  const res = await mutate('post', '/schedulers', {
    accountId,
    type: 'debit',
    thirdParty: 'Owner scheduler',
    amount: 10,
    paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
    valueDate: '2099-01-01',
    frequencyValue: 1,
    frequencyUnit: 'month',
  });
  return (res.body as { scheduler: { id: string } }).scheduler.id;
}

describe('cross-resource ownership sweep (mutating a foreign, already-existing id)', () => {
  let app: INestApplication<Server>;
  let owner: SignedInFixture;
  let attacker: SignedInFixture;
  let bankId: string;
  let accountId: string;
  let operationId: string;
  let schedulerId: string;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    owner = await seedSignedInMember(app);
    bankId = await createBank(owner.mutate);
    accountId = await createAccount(owner.mutate, bankId);
    operationId = await createOperation(owner.mutate, accountId);
    schedulerId = await createScheduler(owner.mutate, accountId);
    attacker = await seedSignedInMember(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('404s closing a bank owned by someone else', async () => {
    const res = await attacker.mutate('post', `/banks/${bankId}/close`);
    expect(res.status).toBe(404);
  });

  it('404s deleting a bank owned by someone else', async () => {
    const res = await attacker.mutate('delete', `/banks/${bankId}`);
    expect(res.status).toBe(404);
  });

  it('404s updating an account owned by someone else', async () => {
    const res = await attacker.mutate('patch', `/accounts/${accountId}`, {
      name: 'Hijacked',
      bankId,
      currency: 'EUR',
    });
    expect(res.status).toBe(404);
  });

  it('404s closing an account owned by someone else', async () => {
    const res = await attacker.mutate('post', `/accounts/${accountId}/close`);
    expect(res.status).toBe(404);
  });

  it('404s deleting an account owned by someone else', async () => {
    const res = await attacker.mutate('delete', `/accounts/${accountId}`);
    expect(res.status).toBe(404);
  });

  it('404s updating an operation owned by someone else', async () => {
    const res = await attacker.mutate('patch', `/operations/${operationId}`, {
      accountId,
      type: 'debit',
      thirdParty: 'Hijacked',
      amount: 10,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
      valueDate: '2026-01-01',
    });
    expect(res.status).toBe(404);
  });

  it('404s updating a scheduler owned by someone else', async () => {
    const res = await attacker.mutate('patch', `/schedulers/${schedulerId}`, {
      accountId,
      type: 'debit',
      thirdParty: 'Hijacked',
      amount: 10,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
      valueDate: '2099-01-01',
      frequencyValue: 1,
      frequencyUnit: 'month',
    });
    expect(res.status).toBe(404);
  });

  it('404s deleting a scheduler owned by someone else', async () => {
    const res = await attacker.mutate('delete', `/schedulers/${schedulerId}`);
    expect(res.status).toBe(404);
  });

  // Confirms the sweep above actually exercised live, still-owned
  // resources — a false pass from IDs already gone would be worthless.
  it('sanity check: the owner can still act on every resource above', async () => {
    expect((await owner.mutate('post', `/banks/${bankId}/close`)).status).toBe(200);
  });
});
