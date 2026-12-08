import { INestApplication } from '@nestjs/common';
import { vi } from 'vitest';
import type { Server } from 'http';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import request from 'supertest';
import { securityEvent } from '../db/schema/index.js';
import { metrics } from '../logging/metrics.js';
import { AuditService, SECURITY_EVENT_RETENTION, SecurityEventType } from './audit.service.js';
import { csrfTokenFor, insertMemberWithCredential } from '../test-support/auth-fixture.js';
import { createTestApp, getDb } from '../test-support/create-test-app.js';
import { WebauthnCryptoService } from '../webauthn/webauthn-crypto.service.js';

function fakeResponseFor(credentialId: string) {
  return {
    id: credentialId,
    rawId: credentialId,
    response: {},
    clientExtensionResults: {},
    type: 'public-key',
  };
}

describe('security audit log', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  it('records the real source address and the resolved member on a known-member failure', async () => {
    const { memberId, credentialId } = await insertMemberWithCredential(app);
    const agent = request.agent(app.getHttpServer());
    const csrfToken = await csrfTokenFor(agent);
    await agent.post('/webauthn/authentication/options').set('x-csrf-token', csrfToken).expect(200);

    vi.spyOn(app.get(WebauthnCryptoService), 'verifyAuthenticationResponse').mockResolvedValueOnce({
      verified: false,
    } as never);
    await agent
      .post('/webauthn/authentication/verify')
      .set('x-csrf-token', csrfToken)
      .send({ response: fakeResponseFor(credentialId) })
      .expect(401);

    const [event] = await getDb(app)
      .select()
      .from(securityEvent)
      .where(
        and(
          eq(securityEvent.eventType, 'webauthn_sign_in_failure'),
          eq(securityEvent.memberId, memberId),
        ),
      )
      .orderBy(desc(securityEvent.createdAt))
      .limit(1);
    expect(event).toBeDefined();
    expect(event.sourceAddress.length).toBeGreaterThan(0);
  });

  it('records a null memberId for a failure against an unknown credential', async () => {
    const agent = request.agent(app.getHttpServer());
    const csrfToken = await csrfTokenFor(agent);
    await agent.post('/webauthn/authentication/options').set('x-csrf-token', csrfToken).expect(200);
    await agent
      .post('/webauthn/authentication/verify')
      .set('x-csrf-token', csrfToken)
      .send({ response: fakeResponseFor('whatever') })
      .expect(401);

    const [event] = await getDb(app)
      .select()
      .from(securityEvent)
      .where(
        and(
          eq(securityEvent.eventType, 'webauthn_sign_in_failure'),
          isNull(securityEvent.memberId),
        ),
      )
      .orderBy(desc(securityEvent.createdAt))
      .limit(1);
    expect(event).toBeDefined();
  });

  it('keeps the details an event gives, and none for an event that gives none', async () => {
    const { memberId } = await insertMemberWithCredential(app);
    const audit = app.get(AuditService);
    await audit.record('operations_imported', memberId, '127.0.0.1', {
      accountId: 'an-account',
      imported: 3,
    });
    await audit.record('operation_batch_deleted', memberId, '127.0.0.1');

    const rows = await getDb(app)
      .select()
      .from(securityEvent)
      .where(eq(securityEvent.memberId, memberId));
    expect(rows.find((row) => row.eventType === 'operations_imported')?.details).toEqual({
      accountId: 'an-account',
      imported: 3,
    });
    expect(rows.find((row) => row.eventType === 'operation_batch_deleted')?.details).toBeNull();
  });

  it('is best-effort: a write that violates the schema is swallowed, not thrown', async () => {
    const audit = app.get(AuditService);
    await expect(
      audit.record('not_a_real_event_type' as SecurityEventType, null, '127.0.0.1'),
    ).resolves.toBeUndefined();
  });

  it('counts an event once written, and not one that failed to write', async () => {
    const counted = vi.spyOn(metrics, 'securityEvent');
    const audit = app.get(AuditService);

    await audit.record('session_revoked', null, '127.0.0.1');
    await audit.record('not_a_real_event_type' as SecurityEventType, null, '127.0.0.1');

    expect(counted.mock.calls).toEqual([['session_revoked']]);
    counted.mockRestore();
  });

  it('prunes the events older than the retention and keeps the newer ones', async () => {
    const db = getDb(app);
    const boundary = sql`now() - ${SECURITY_EVENT_RETENTION}::interval`;
    const [expired, kept] = await db
      .insert(securityEvent)
      .values([
        {
          eventType: 'session_revoked',
          sourceAddress: '127.0.0.1',
          createdAt: sql`${boundary} - interval '1 minute'`,
        },
        {
          eventType: 'session_revoked',
          sourceAddress: '127.0.0.1',
          createdAt: sql`${boundary} + interval '1 minute'`,
        },
      ])
      .returning({ id: securityEvent.id });

    await app.get(AuditService).prune();

    const left = await db
      .select({ id: securityEvent.id })
      .from(securityEvent)
      .where(inArray(securityEvent.id, [expired.id, kept.id]));
    expect(left).toEqual([kept]);
  });
});
