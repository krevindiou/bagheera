import { HttpStatus } from '@nestjs/common';
import { BusinessError } from '../common/filters/business-error.js';

/**
 * The most of each thing one member can hold — deleted ones aside, closed
 * ones included. Far beyond what a real household keeps; low enough that a
 * script can't pile rows up without end. Schedulers matter most, since each
 * one keeps generating operations on its own.
 */
export const MEMBER_QUOTAS = {
  banks: 50,
  accounts: 200,
  schedulers: 200,
  reports: 100,
  // Counted in deleted banks and accounts too: their rows are kept, so
  // deleting must not free room for more.
  operations: 200_000,
} as const;

export type QuotaKind = keyof typeof MEMBER_QUOTAS;

/** Refuses a create of `adding` that would take the member past their quota of `kind`. */
export function requireBelowQuota(kind: QuotaKind, held: number, adding = 1): void {
  const limit = MEMBER_QUOTAS[kind];
  if (held + adding > limit) {
    throw new BusinessError(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'quota_exceeded',
      `You can have at most ${limit} ${kind}.`,
      { limit, kind },
    );
  }
}
