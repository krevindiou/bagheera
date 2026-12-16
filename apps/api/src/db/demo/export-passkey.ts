// `pnpm db:demo:export`: writes the member of this database (DEMO_EMAIL picks
// one when there are several) and its passkeys' public halves to
// DEMO_PASSKEY_FILE, for `pnpm db:demo` to give every worktree's database.
// Run once in the main checkout. Public keys only: the private ones never
// leave the authenticator.
import 'dotenv/config';
import { writeFile } from 'node:fs/promises';
import { eq, sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { member, webauthnCredential } from '../schema/index.js';
import { DEMO_PASSKEY_FILE, parseDemoPasskey, type DemoPasskey } from './demo.js';

/** The member to export (by `email`, or the only one) and its passkeys, as the import reads them. */
export async function exportDemoPasskey(db: NodePgDatabase, email?: string): Promise<DemoPasskey> {
  const members = await db
    .select({
      id: member.id,
      email: member.email,
      country: member.country,
      locale: member.locale,
      timeZone: member.timeZone,
    })
    .from(member)
    .where(email ? sql`lower(${member.email}) = lower(${email})` : undefined)
    .limit(2);
  if (members.length !== 1) {
    throw new Error(
      members.length === 0
        ? `No member ${email ? `with email ${email}` : 'in this database'}: sign up first.`
        : 'Several members in this database: pick one with EMAIL=<address>.',
    );
  }
  const { id, ...exported } = members[0];
  const credentials = await db
    .select({
      credentialId: webauthnCredential.credentialId,
      publicKey: webauthnCredential.publicKey,
      transports: webauthnCredential.transports,
      deviceName: webauthnCredential.deviceName,
    })
    .from(webauthnCredential)
    .where(eq(webauthnCredential.memberId, id));
  // Checked as the import checks it, so a bad export fails here rather than in every worktree.
  return parseDemoPasskey({ member: exported, credentials });
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not set');
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const passkey = await exportDemoPasskey(drizzle(pool), process.env.DEMO_EMAIL || undefined);
    await writeFile(DEMO_PASSKEY_FILE, `${JSON.stringify(passkey, null, 2)}\n`);
    console.log(
      `Exported ${passkey.member.email} and ${passkey.credentials.length} passkey(s) to ${DEMO_PASSKEY_FILE}.`,
    );
  } finally {
    await pool.end();
  }
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
