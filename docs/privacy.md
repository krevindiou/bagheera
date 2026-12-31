# Privacy, for instance operators

Whoever runs a Bagheera instance for other people is responsible for their
data: under the GDPR, you are the controller, not the project. Bagheera has no
privacy policy or legal notice of its own, since it can't know who you are, how
to reach you or which options you turned on. Write yours, host them anywhere,
and set `PRIVACY_URL` and `LEGAL_URL` in `docker/prod.env`: the sign-in and
sign-up pages then link to them. Unset, no link shows. In France, a site open
to the public needs a legal notice (_mentions légales_) naming who runs it.

By default anyone who reaches the site can sign up, and you become their
controller too. To keep an instance to the people you host it for, list their
addresses, or `@domains`, in `SIGNUP_ALLOWED_EMAILS` in `docker/prod.env`.
Anyone else gets the same "check your email" answer and no email, so the
sign-up page can't be used to find out who is on the list.

This page lists what an instance stores and where, to write that policy from.

## What is stored

In Postgres:

- **The member**: email address (and a pending new one during an email
  change), country, language, time zone and when they last signed in.
- **Passkeys**: their public key, transports, the name the member gave
  them and whether the authenticator reports them as synced (backed up to a
  password manager or cloud keychain). The private key never leaves the
  member's device or password manager.
- **What the member enters or imports**: banks, accounts, operations,
  scheduled operations, reports and remembered label corrections. An imported
  bank file is not kept: only a fingerprint of the account it named and, on
  each imported operation, the file's own label and the bank's identifier for
  the row, if it gave one.
- **The security event log** (`security_event`): sign-ins, passkey and email
  changes, deletions, exports and the like, each with the source IP address.
  Events older than one year are deleted every hour.

In Valkey:

- **Sessions**: the member id, the browser's user agent and IP address. A
  session ends after its idle timeout or 8 hours at most.
- **A bank file being imported**, encrypted, for one hour at most.
- **The last operation search** on each account (its criteria, typed text
  included), until the session's idle timeout.
- **Queued emails**, with their recipient and content, until sent; one that
  fails stays a week (the last 1000 at most), for diagnosis.
- **Rate-limit counters**, kept by source IP address (in full for IPv4, only
  the network prefix for IPv6), by member id for much of what a signed-in
  member does, or by a hash of an email address. Each is gone within two days.

Container logs (the api's request logs) can hold IP addresses: how long they
are kept is up to your host.

## Who else receives data

- **Your SMTP provider** (`EMAIL_SMTP_URL`) carries the sign-up, email change
  and alert emails, and the encrypted backup email if you use it.
- **Sentry**, only if you set `SENTRY_DSN` (api) or `WEB_SENTRY_DSN` (SPA):
  errors, traces and warning logs. Both sides strip what they can before
  sending (one-time keys in URLs, query parameters bound to SQL, the
  visitor's address), but an error can still name the page or request it
  happened on. Name Sentry in your policy if you turn it on.
- **Your backup destinations**: the nightly dump goes to restic and/or an
  age-encrypted email (see [backup-restore.md](backup-restore.md)).

Nothing else leaves the instance: no analytics, no third-party fonts or
scripts.

## Deleting an account

A member deletes their own account under Settings → My data → Delete all my
data, after confirming with a passkey. In one transaction this erases the member, their
passkeys, everything listed under "What is stored" in Postgres and their
security events, then ends all their sessions. One `member_deleted` event,
with no member and no details, records that it happened.

The member can first export their operations as CSV from the same page; the
rest (banks, accounts, scheduled operations, reports) has no export.

A deleted account stays in the **backups** made before the deletion until
they age out: with the default restic retention (`BACKUP_KEEP_DAILY`,
`BACKUP_KEEP_WEEKLY`, `BACKUP_KEEP_MONTHLY`: 7/4/6), up to six months. Emailed
backups stay in the mailbox until you delete them. Say so in your policy, and
when you restore a backup, delete again the accounts that were deleted since.
