import { INestApplication } from '@nestjs/common';
import type { Server } from 'http';
import request from 'supertest';
import { csrfTokenFor, seedSignedInMember, uniqueEmail } from '../test-support/auth-fixture.js';
import { createTestApp } from '../test-support/create-test-app.js';

async function attemptRegister(
  agent: ReturnType<typeof request.agent>,
  csrfToken: string,
  email: string,
): Promise<number> {
  const res = await agent
    .post('/members/register')
    .set('x-csrf-token', csrfToken)
    .send({ email, country: 'FR' });
  return res.status;
}

describe('rate limiting', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  // Registration: 5/min per email, so sign-ups can't flood one mailbox.
  it('locks out the identifier dimension once its budget is exhausted', async () => {
    const email = uniqueEmail('ratelimit');
    const agent = request.agent(app.getHttpServer());
    const csrfToken = await csrfTokenFor(agent);

    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      statuses.push(await attemptRegister(agent, csrfToken, email));
    }
    expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
  });

  it('shares the identifier lockout across letter case (cbab0fd6 regression)', async () => {
    const label = `CaseTest-${Date.now()}`;
    const upper = `${label}@Example.Test`;
    const lower = upper.toLowerCase();

    const agent = request.agent(app.getHttpServer());
    const csrfToken = await csrfTokenFor(agent);
    for (let i = 0; i < 6; i++) {
      await attemptRegister(agent, csrfToken, upper);
    }
    const throttledOnUpper = await attemptRegister(agent, csrfToken, upper);
    expect(throttledOnUpper).toBe(429);

    // Case variants share one normalized key.
    const throttledOnLower = await attemptRegister(agent, csrfToken, lower);
    expect(throttledOnLower).toBe(429);
  });

  it('pools plus-tagged variants of one mailbox on a budget the untagged address never draws on', async () => {
    const [local, domain] = uniqueEmail('tagged').split('@');
    const agent = request.agent(app.getHttpServer());
    const csrfToken = await csrfTokenFor(agent);

    const statuses: number[] = [];
    for (let tag = 1; tag <= 6; tag++) {
      statuses.push(await attemptRegister(agent, csrfToken, `${local}+${tag}@${domain}`));
    }
    expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);

    expect(await attemptRegister(agent, csrfToken, `${local}@${domain}`)).toBe(201);
  });

  it('applies an explicit @RateLimit override distinct from the default budget', async () => {
    // Step-up options: 10/min, IP dimension only (no ×4 multiplier without
    // identifierField).
    const { agent, getCsrfToken } = await seedSignedInMember(app);

    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const csrfToken = await getCsrfToken();
      const res = await agent.post('/webauthn/step-up/options').set('x-csrf-token', csrfToken);
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it('never throttles a route marked @SkipRateLimit, however many times it is called', async () => {
    const agent = request.agent(app.getHttpServer());

    // Sign-out ends the session each time, so each call needs a fresh token.
    for (let i = 0; i < 15; i++) {
      const csrfToken = await csrfTokenFor(agent);
      await agent.post('/auth/sign-out').set('x-csrf-token', csrfToken).expect(200);
    }
  });

  describe('the per-member write budget (MEMBER_WRITE_LIMIT)', () => {
    async function spendWholeBudget(
      mutate: Awaited<ReturnType<typeof seedSignedInMember>>['mutate'],
    ): Promise<string> {
      const bankId = (
        (await mutate('post', '/banks/choice', { name: 'Bank' })).body as { id: string }
      ).id;
      for (let i = 1; i < 60; i++) {
        expect((await mutate('patch', `/banks/${bankId}`, { name: `Bank ${i}` })).status).toBe(200);
      }
      return bankId;
    }

    it('allows 60 writes a minute, shared across every route', async () => {
      const { mutate } = await seedSignedInMember(app);
      const bankId = await spendWholeBudget(mutate);

      const res = await mutate('post', '/accounts', {
        bankId,
        name: 'One too many',
        currency: 'EUR',
      });
      expect(res.status).toBe(429);
    });

    it("keeps each member's budget apart, even from the same address", async () => {
      const first = await seedSignedInMember(app);
      await spendWholeBudget(first.mutate);

      const second = await seedSignedInMember(app);
      const res = await second.mutate('post', '/banks/choice', { name: 'Still fine' });
      expect(res.status).toBe(200);
    });

    it('leaves reads alone', async () => {
      const { agent, mutate } = await seedSignedInMember(app);
      await spendWholeBudget(mutate);

      await agent.get('/banks').expect(200);
    });
  });

  it("scopes the identifier dimension to its own route — exhausting registration's budget doesn't affect sign-up options", async () => {
    const identifier = uniqueEmail('scoped');
    const registerAgent = request.agent(app.getHttpServer());
    const registerCsrf = await csrfTokenFor(registerAgent);
    for (let i = 0; i < 6; i++) {
      await attemptRegister(registerAgent, registerCsrf, identifier);
    }
    expect(await attemptRegister(registerAgent, registerCsrf, identifier)).toBe(429);

    // WebauthnSignupController.options() keys its own identifier dimension
    // off `key` — sent here with the very same value, it still gets through
    // the guard (and fails later, as the invalid sign-up key it is).
    const signupAgent = request.agent(app.getHttpServer());
    const signupCsrf = await csrfTokenFor(signupAgent);
    const res = await signupAgent
      .post('/webauthn/signup/options')
      .set('x-csrf-token', signupCsrf)
      .send({ key: identifier });
    expect(res.status).toBe(400);
  });
});
