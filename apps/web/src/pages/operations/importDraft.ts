import type { Preview, PreviewRow } from './import.types';

// Third-party problems a Member can fix by typing another label.
const FIXABLE_REASONS = new Set(['third_party_missing', 'third_party_too_long']);

export function canEditLabel(row: PreviewRow): boolean {
  return row.status !== 'invalid' || (row.reason !== null && FIXABLE_REASONS.has(row.reason));
}

// A skipped row whose recorded operation is not reconciled yet.
export function canReconcileRecorded(row: PreviewRow): boolean {
  return row.status === 'skipped' && row.recorded !== null && !row.recorded.reconciled;
}

export interface AccountFigures {
  balance: number;
  reconciledBalance: number;
}

/**
 * The import draft: the Member's pending decision on the uploaded statement,
 * made on the preview it holds. It is sent with the confirmation and never
 * saved before. The edits of single rows (labels, payment methods, categories,
 * transfers) are not part of it: see `useImportChoices`.
 */
export interface ImportDraft {
  readonly preview: Preview | null;
  // The skipped rows imported anyway.
  readonly included: ReadonlySet<number>;
  // Whether the operations imported, and the recorded operations that skipped
  // rows match, are marked reconciled.
  readonly reconcileImported: boolean;
  // The rows where the Member overrides that for the recorded operation.
  readonly recordedOverrides: ReadonlyMap<number, boolean>;
  // Whether the Member accepts a statement that seems to come from another
  // account.
  readonly acceptMismatch: boolean;
}

export const INITIAL_DRAFT: ImportDraft = {
  preview: null,
  included: new Set(),
  reconcileImported: true,
  recordedOverrides: new Map(),
  acceptMismatch: false,
};

// What the draft needs of the Member's edits on single rows.
export interface RowEdits {
  categoryOf(row: PreviewRow): string;
  // The other account of the row's transfer; null when the row is no
  // transfer, or an external one.
  transferAccountOf(row: PreviewRow): string | null;
}

const rowsOf = (draft: ImportDraft) => draft.preview?.rows ?? [];

export function willImport(draft: ImportDraft, row: PreviewRow): boolean {
  return row.status === 'import' || (row.status === 'skipped' && draft.included.has(row.line));
}

// Invalid, or will be imported without a category.
export function needsAttention(draft: ImportDraft, row: PreviewRow, edits: RowEdits): boolean {
  return row.status === 'invalid' || (willImport(draft, row) && edits.categoryOf(row) === '');
}

// Whether the confirmation reconciles the operation a skipped row matches.
export function reconcilesRecorded(draft: ImportDraft, line: number): boolean {
  return draft.recordedOverrides.get(line) ?? draft.reconcileImported;
}

// The lines whose recorded operation the confirmation reconciles.
export function reconcileLines(draft: ImportDraft): number[] {
  return rowsOf(draft)
    .filter(
      (row) =>
        canReconcileRecorded(row) &&
        !draft.included.has(row.line) &&
        reconcilesRecorded(draft, row.line),
    )
    .map((row) => row.line);
}

export function toImportCount(draft: ImportDraft): number {
  return (draft.preview?.importCount ?? 0) + draft.included.size;
}

export function reconcileCount(draft: ImportDraft): number {
  return reconcileLines(draft).length;
}

// What the account's balance and reconciled balance become once the
// confirmation runs, in minor units: the rows to import (those of the file, and
// the skipped ones imported anyway) add to both when they are imported
// reconciled, the recorded operations reconciled add to the reconciled one.
export function projectBalances(draft: ImportDraft): AccountFigures | null {
  if (!draft.preview) return null;
  const reconciled = new Set(reconcileLines(draft));
  let { balance, reconciledBalance } = draft.preview.account;
  for (const row of draft.preview.rows) {
    if (row.status === 'invalid' || row.amount === null) continue;
    const signed = (row.type === 'credit' ? 1 : -1) * row.amount;
    if (willImport(draft, row)) {
      balance += signed;
      if (draft.reconcileImported) reconciledBalance += signed;
    } else if (reconciled.has(row.line)) {
      reconciledBalance += signed;
    }
  }
  return { balance, reconciledBalance };
}

// The statement seems to come from another account.
export function accountMismatch(draft: ImportDraft): boolean {
  const check = draft.preview?.statement.accountCheck;
  return check === 'different' || check === 'elsewhere';
}

// The account and the other account of each transfer imported, whose data the
// confirmation changes.
export function touchedAccounts(draft: ImportDraft, accountId: string, edits: RowEdits): string[] {
  const others = rowsOf(draft).flatMap((row) => {
    const other = edits.transferAccountOf(row);
    return other !== null && willImport(draft, row) ? [other] : [];
  });
  return [...new Set([accountId, ...others])];
}

// Why the draft cannot be confirmed as it stands, if anything keeps it.
export function confirmBlocker(draft: ImportDraft): 'nothing' | 'mismatch' | null {
  if (toImportCount(draft) === 0 && reconcileCount(draft) === 0) return 'nothing';
  if (accountMismatch(draft) && !draft.acceptMismatch) return 'mismatch';
  return null;
}

// What the confirmation sends of the draft.
export function confirmFields(draft: ImportDraft) {
  if (!draft.preview) throw new Error('No preview to confirm');
  return {
    revision: draft.preview.revision,
    includedLines: [...draft.included],
    reconcile: draft.reconcileImported,
    reconcileLines: reconcileLines(draft),
    acceptAccountMismatch: accountMismatch(draft) && draft.acceptMismatch,
  };
}

export function toggleIncluded(draft: ImportDraft, line: number): ImportDraft {
  const included = new Set(draft.included);
  if (!included.delete(line)) included.add(line);
  return { ...draft, included };
}

export function toggleReconcileRecorded(draft: ImportDraft, line: number): ImportDraft {
  return {
    ...draft,
    recordedOverrides: new Map(draft.recordedOverrides).set(line, !reconcilesRecorded(draft, line)),
  };
}

// A new choice for the whole file replaces the choices made row by row.
export function chooseReconcile(draft: ImportDraft, reconcileImported: boolean): ImportDraft {
  return { ...draft, reconcileImported, recordedOverrides: new Map() };
}

// `keepView` keeps the skipped rows included and the row choices on
// reconciling that still apply to the new preview; otherwise they start over.
export function onNewPreview(draft: ImportDraft, preview: Preview, keepView: boolean): ImportDraft {
  if (!keepView) {
    return { ...draft, preview, included: new Set(), recordedOverrides: new Map() };
  }
  const stillSkipped = new Set(
    preview.rows.filter((row) => row.status === 'skipped').map((row) => row.line),
  );
  const reconcilable = new Set(preview.rows.filter(canReconcileRecorded).map((row) => row.line));
  return {
    ...draft,
    preview,
    included: new Set([...draft.included].filter((line) => stillSkipped.has(line))),
    recordedOverrides: new Map(
      [...draft.recordedOverrides].filter(([line]) => reconcilable.has(line)),
    ),
  };
}

// A new file starts the draft over; the whole-file reconcile choice stays.
export function onNewUpload(draft: ImportDraft): ImportDraft {
  return { ...INITIAL_DRAFT, reconcileImported: draft.reconcileImported };
}
