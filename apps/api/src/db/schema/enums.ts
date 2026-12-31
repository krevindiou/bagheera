import { pgEnum } from 'drizzle-orm/pg-core';
import {
  ENTRY_TYPES,
  FREQUENCY_UNITS,
  REPORT_BREAKDOWNS,
  REPORT_DISPLAYS,
  REPORT_MEASURES,
  REPORT_PERIODS,
  REPORT_RANGES,
} from '@bagheera/reference-data';
import { SUPPORTED_LOCALES } from '../../common/locale.js';

// Shared debit/credit typing used by PaymentMethod, Category, Operation and
// Scheduler.
export const entryTypeEnum = pgEnum('entry_type', ENTRY_TYPES);

// Member's UI/email language; edit SUPPORTED_LOCALES, not this line.
export const localeEnum = pgEnum('locale', SUPPORTED_LOCALES);

// Scheduler recurrence unit.
export const frequencyUnitEnum = pgEnum('frequency_unit', FREQUENCY_UNITS);

// A report's measure, display, chart period, breakdown dimension and date range.
export const reportMeasureEnum = pgEnum('report_measure', REPORT_MEASURES);
export const reportDisplayEnum = pgEnum('report_display', REPORT_DISPLAYS);
export const reportPeriodEnum = pgEnum('report_period', REPORT_PERIODS);
export const reportBreakdownEnum = pgEnum('report_breakdown', REPORT_BREAKDOWNS);
export const reportRangeEnum = pgEnum('report_range', REPORT_RANGES);

// Audit-log event kinds (see AuditService).
export const securityEventTypeEnum = pgEnum('security_event_type', [
  'email_change_requested',
  'email_changed',
  'operation_batch_deleted',
  'operation_batch_reconciled',
  'operations_imported',
  'label_corrections_deleted',
  'scheduler_deleted',
  'scheduler_batch_deleted',
  'report_deleted',
  // No longer recorded, but past events may hold it.
  'report_batch_deleted',
  'bank_closed',
  'bank_deleted',
  'account_closed',
  'account_deleted',
  'webauthn_credential_registered',
  'webauthn_credential_removed',
  'webauthn_sign_in_success',
  'webauthn_sign_in_failure',
  'signup_confirmation_issued',
  'passkey_signup_completed',
  'step_up_verified',
  'session_revoked',
  'other_sessions_revoked',
  'session_device_mismatch',
  'session_address_changed',
  'operation_batch_unreconciled',
  'operation_batch_updated',
  'operations_exported',
  'member_deleted',
]);
