import type { Request } from 'express';

export const RATE_LIMIT_OPTIONS = Symbol('RATE_LIMIT_OPTIONS');

// Runtime twin of oxlint-plugin.mjs's MUTATING_HTTP_DECORATORS.
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function isMutatingRequest(req: Request): boolean {
  return MUTATING_METHODS.has(req.method);
}

// The IP dimension is looser than the identifier one: many legitimate
// accounts can share an address (NAT), so the per-account limit should
// bite first.
const DEFAULT_IP_BUDGET_MULTIPLIER = 4;

export interface RateLimitOptions {
  /** Requests allowed within `durationSeconds` before throttling kicks in. */
  points: number;
  durationSeconds: number;
  /**
   * `req.body` field naming a second, independent dimension (e.g.
   * `'email'`). Absent from the body: only the IP dimension applies.
   */
  identifierField?: string;
  /**
   * The IP dimension's budget. Defaults to `points *
   * DEFAULT_IP_BUDGET_MULTIPLIER`, or `points` without `identifierField`.
   */
  ipPoints?: number;
  /**
   * Narrows the budget to the requests this returns true for; the rest pass
   * straight through without consuming anything. For a route whose cost
   * depends on the caller's state — e.g. the CSRF mint only stores anything
   * for a caller that has no session yet.
   */
  appliesTo?: (req: Request) => boolean;
  /**
   * Key the budget on the signed-in member instead of the address, so a
   * shared address doesn't pool everyone's requests. Falls back to the
   * address without a member.
   */
  perMember?: boolean;
  /** Share one counter across every route naming the same scope, instead of one per route. */
  scope?: string;
  /**
   * A further budget for a plus-tagged `identifierField` email, keyed on the
   * mailbox it delivers to, so tag variants share one count. Untagged
   * addresses never draw on it.
   */
  taggedMailbox?: { points: number; durationSeconds: number };
}

export function ipPointsFor(options: RateLimitOptions): number {
  if (options.ipPoints !== undefined) {
    return options.ipPoints;
  }
  return options.identifierField ? options.points * DEFAULT_IP_BUDGET_MULTIPLIER : options.points;
}

export const DEFAULT_RATE_LIMIT: RateLimitOptions = {
  points: 5,
  durationSeconds: 60,
};

/**
 * Each tag variant of an address is its own identifier, so without this one
 * inbox could be mailed once per variant. A person signing up rarely tries
 * more than a couple of tags.
 */
export const TAGGED_MAILBOX_LIMIT = { points: 5, durationSeconds: 24 * 60 * 60 };

/**
 * Anonymous, and each accepted request mails the address: kept short per
 * address and source, with tag variants pooled per mailbox.
 */
export const REGISTRATION_LIMIT: RateLimitOptions = {
  points: 5,
  durationSeconds: 60,
  identifierField: 'email',
  taggedMailbox: TAGGED_MAILBOX_LIMIT,
};

/**
 * Every create, edit and delete a member makes, across all their data, draws
 * on one shared budget. Plenty for anyone clicking through the app; what it
 * stops is a script, where one request can cost the database far more than
 * itself (a scheduler save generates up to a thousand operations).
 */
export const MEMBER_WRITE_LIMIT: RateLimitOptions = {
  points: 60,
  durationSeconds: 60,
  perMember: true,
  scope: 'member-writes',
  appliesTo: isMutatingRequest,
};

/**
 * The CSV export reads a member's whole ledger in one request: a few a day
 * is all a member needs, and a stolen session can't pull it in a loop.
 */
export const MEMBER_EXPORT_LIMIT: RateLimitOptions = {
  points: 5,
  durationSeconds: 3600,
  perMember: true,
  scope: 'member-exports',
};

/** Operation search, on every verb: reading a remembered search runs it again. */
export const MEMBER_SEARCH_LIMIT: RateLimitOptions = {
  points: 60,
  durationSeconds: 60,
  perMember: true,
  scope: 'member-searches',
};

/**
 * An import preview records nothing, and a Member changing the rows of a file
 * asks for one after each change: it must not draw on the write budget, or
 * reviewing a file would leave nothing for confirming it.
 */
export const MEMBER_IMPORT_PREVIEW_LIMIT: RateLimitOptions = {
  points: 60,
  durationSeconds: 60,
  perMember: true,
  scope: 'member-import-previews',
};

/**
 * The dashboard computes every homepage report at once, so a read here can
 * cost the database dozens of queries. Covers a member flicking through the
 * chart ranges, not a script polling it.
 */
export const MEMBER_DASHBOARD_LIMIT: RateLimitOptions = {
  points: 30,
  durationSeconds: 60,
  perMember: true,
  scope: 'member-dashboard',
};

/** Report reads: listing them, and computing one report's chart. */
export const MEMBER_REPORT_READ_LIMIT: RateLimitOptions = {
  points: 120,
  durationSeconds: 60,
  perMember: true,
  scope: 'member-report-reads',
};

/**
 * A scheduler listing works out each row's next occurrence, so a read here is
 * not free. Covers paging through the lists, not a script polling them.
 */
export const MEMBER_SCHEDULER_READ_LIMIT: RateLimitOptions = {
  points: 60,
  durationSeconds: 60,
  perMember: true,
  scope: 'member-scheduler-reads',
};
