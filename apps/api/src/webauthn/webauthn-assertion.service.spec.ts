import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { vi } from 'vitest';
import {
  WebauthnAssertionService,
  type WebauthnCredentialRow,
} from './webauthn-assertion.service.js';
import type { WebauthnCryptoService } from './webauthn-crypto.service.js';

const CREDENTIAL = {
  id: 'row-1',
  memberId: 'member-1',
  credentialId: 'cred-1',
  publicKey: Buffer.from([1, 2, 3, 4]).toString('base64'),
  counter: 5,
  transports: null,
  deviceName: null,
  backedUp: null,
  createdAt: new Date(),
  lastUsedAt: null,
} satisfies WebauthnCredentialRow;

const RESPONSE = { id: 'cred-1' } as unknown as AuthenticationResponseJSON;

const CONFIG_VALUES: Record<string, string> = {
  RP_ID: 'example.test',
  RP_NAME: 'Example',
  RP_ORIGIN: 'https://example.test',
};

function setup(rows: WebauthnCredentialRow[] = [], updatedRows = [{ id: 'row-1' }]) {
  const where = vi.fn().mockResolvedValue(rows);
  const returning = vi.fn().mockResolvedValue(updatedRows);
  const updateWhere = vi.fn().mockReturnValue({ returning });
  const set = vi.fn().mockReturnValue({ where: updateWhere });
  const db = {
    select: vi.fn().mockReturnValue({ from: vi.fn().mockReturnValue({ where }) }),
    update: vi.fn().mockReturnValue({ set }),
  };
  const config = { getOrThrow: (key: string) => CONFIG_VALUES[key] };
  const crypto = { verifyAuthenticationResponse: vi.fn() };
  const service = new WebauthnAssertionService(
    db as unknown as NodePgDatabase,
    config as unknown as ConfigService,
    crypto as unknown as WebauthnCryptoService,
  );
  return { service, db, set, updateWhere, returning, crypto };
}

describe('WebauthnAssertionService', () => {
  describe('findCredential', () => {
    it('returns the row for a known credential id', async () => {
      const { service } = setup([CREDENTIAL]);

      await expect(service.findCredential('cred-1')).resolves.toBe(CREDENTIAL);
    });

    it('returns undefined for an unknown credential id', async () => {
      const { service } = setup([]);

      await expect(service.findCredential('nope')).resolves.toBeUndefined();
    });

    it.each([
      ['empty', ''],
      ['NUL-bearing', 'cred\u00001'],
      ['non-base64url', 'cred+/='],
    ])('returns undefined without querying for a %s id', async (_label, id) => {
      const { service, db } = setup([CREDENTIAL]);

      await expect(service.findCredential(id)).resolves.toBeUndefined();
      expect(db.select).not.toHaveBeenCalled();
    });

    it('returns undefined without querying for a non-string id', async () => {
      const { service, db } = setup([CREDENTIAL]);

      await expect(service.findCredential(42 as unknown as string)).resolves.toBeUndefined();
      expect(db.select).not.toHaveBeenCalled();
    });
  });

  describe('verify', () => {
    it('checks the response against the stored credential and returns the new counter', async () => {
      const { service, crypto } = setup();
      crypto.verifyAuthenticationResponse.mockResolvedValue({
        verified: true,
        authenticationInfo: { newCounter: 6, credentialBackedUp: true },
      });

      await expect(service.verify(CREDENTIAL, RESPONSE, 'challenge')).resolves.toEqual({
        verified: true,
        newCounter: 6,
        backedUp: true,
      });
      expect(crypto.verifyAuthenticationResponse).toHaveBeenCalledWith({
        response: RESPONSE,
        expectedChallenge: 'challenge',
        expectedOrigin: 'https://example.test',
        expectedRPID: 'example.test',
        credential: {
          id: 'cred-1',
          publicKey: Buffer.from([1, 2, 3, 4]),
          counter: 5,
          transports: undefined,
        },
      });
    });

    it('passes stored transports through', async () => {
      const { service, crypto } = setup();
      crypto.verifyAuthenticationResponse.mockResolvedValue({
        verified: true,
        authenticationInfo: { newCounter: 6, credentialBackedUp: true },
      });

      await service.verify({ ...CREDENTIAL, transports: ['internal'] }, RESPONSE, 'challenge');

      expect(crypto.verifyAuthenticationResponse).toHaveBeenCalledWith(
        expect.objectContaining({
          credential: expect.objectContaining({ transports: ['internal'] }) as unknown,
        }),
      );
    });

    it('reports an unverified assertion as not verified', async () => {
      const { service, crypto } = setup();
      crypto.verifyAuthenticationResponse.mockResolvedValue({
        verified: false,
      });

      await expect(service.verify(CREDENTIAL, RESPONSE, 'challenge')).resolves.toEqual({
        verified: false,
      });
    });

    it('reports a rejected assertion as not verified, logging why', async () => {
      const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      const { service, crypto } = setup();
      crypto.verifyAuthenticationResponse.mockRejectedValue(
        new Error(
          'Unexpected authentication response origin "https://evil.test", expected "https://example.test"',
        ),
      );

      await expect(service.verify(CREDENTIAL, RESPONSE, 'challenge')).resolves.toEqual({
        verified: false,
      });
      expect(warn).toHaveBeenCalledWith(
        'Passkey assertion rejected: Unexpected authentication response origin "https://evil.test", expected "https://example.test"',
      );
      warn.mockRestore();
    });

    it('keeps the challenges out of the log on a challenge mismatch', async () => {
      const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      const { service, crypto } = setup();
      crypto.verifyAuthenticationResponse.mockRejectedValue(
        new Error('Unexpected authentication response challenge "received", expected "challenge"'),
      );

      await service.verify(CREDENTIAL, RESPONSE, 'challenge');

      expect(warn).toHaveBeenCalledTimes(1);
      const [logged] = warn.mock.calls[0] as [string];
      expect(logged).not.toContain('received');
      expect(logged).not.toContain('"challenge"');
      expect(logged).not.toContain(CREDENTIAL.publicKey);
      warn.mockRestore();
    });

    it('does not log a plain unverified assertion', async () => {
      const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      const { service, crypto } = setup();
      crypto.verifyAuthenticationResponse.mockResolvedValue({ verified: false });

      await service.verify(CREDENTIAL, RESPONSE, 'challenge');

      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    });

    it('never writes to the database', async () => {
      const { service, db, crypto } = setup();
      crypto.verifyAuthenticationResponse.mockResolvedValue({
        verified: true,
        authenticationInfo: { newCounter: 6, credentialBackedUp: true },
      });

      await service.verify(CREDENTIAL, RESPONSE, 'challenge');

      expect(db.update).not.toHaveBeenCalled();
    });
  });

  describe('recordUse', () => {
    it('stores the new counter, the backup state and a last-used time on that credential, and reports it', async () => {
      const { service, db, set, updateWhere, returning } = setup();

      await expect(
        service.recordUse(CREDENTIAL, { verified: true, newCounter: 6, backedUp: true }),
      ).resolves.toBe(true);

      expect(db.update).toHaveBeenCalledTimes(1);
      expect(set).toHaveBeenCalledWith({
        counter: 6,
        backedUp: true,
        lastUsedAt: expect.any(Date) as unknown,
      });
      expect(updateWhere).toHaveBeenCalledTimes(1);
      expect(returning).toHaveBeenCalledTimes(1);
    });

    it('reports a credential removed since it was read', async () => {
      const { service } = setup([], []);

      await expect(
        service.recordUse(CREDENTIAL, { verified: true, newCounter: 6, backedUp: true }),
      ).resolves.toBe(false);
    });
  });
});
