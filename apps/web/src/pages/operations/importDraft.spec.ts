import type { Preview, PreviewRow } from './import.types';
import {
  accountMismatch,
  canEditLabel,
  canReconcileRecorded,
  chooseReconcile,
  confirmBlocker,
  confirmFields,
  INITIAL_DRAFT,
  isUncategorized,
  onNewPreview,
  onNewUpload,
  projectBalances,
  reconcileCount,
  reconcileLines,
  reconcilesRecorded,
  toggleIncluded,
  toggleReconcileRecorded,
  toImportCount,
  touchedAccounts,
  willImport,
  type ImportDraft,
  type RowEdits,
} from './importDraft';

function row(overrides: Partial<PreviewRow>): PreviewRow {
  return {
    line: 1,
    status: 'import',
    reason: null,
    recorded: null,
    ...overrides,
  } as PreviewRow;
}

const recorded = (reconciled: boolean) =>
  ({ valueDate: '2026-03-05', thirdParty: 'Bakery', matchedBy: 'details', reconciled }) as const;

const credit = (line: number, amount: number, status: PreviewRow['status'] = 'import') =>
  row({ line, status, type: 'credit', amount });
const debit = (line: number, amount: number, status: PreviewRow['status'] = 'import') =>
  row({ line, status, type: 'debit', amount });
// A skipped row whose recorded operation is not reconciled yet.
const reconcilable = (line: number, amount = 10_000) =>
  row({ line, status: 'skipped', type: 'credit', amount, recorded: recorded(false) });

function previewOf(rows: PreviewRow[], overrides: Partial<Preview> = {}): Preview {
  return {
    revision: 'r1',
    importCount: rows.filter((r) => r.status === 'import').length,
    skippedCount: rows.filter((r) => r.status === 'skipped').length,
    invalidCount: rows.filter((r) => r.status === 'invalid').length,
    statement: { accountCheck: 'unknown', otherAccountId: null },
    account: { balance: 1_000_000, reconciledBalance: 600_000 },
    rows,
    ...overrides,
  } as Preview;
}

function draftOf(rows: PreviewRow[], overrides: Partial<ImportDraft> = {}): ImportDraft {
  return { ...INITIAL_DRAFT, preview: previewOf(rows), ...overrides };
}

const edits = (categories: Record<number, string> = {}, transfers: Record<number, string> = {}) =>
  ({
    categoryOf: (r) => categories[r.line] ?? '',
    transferAccountOf: (r) => transfers[r.line] ?? null,
  }) satisfies RowEdits;

describe('canEditLabel', () => {
  it('allows a row that can be imported', () => {
    expect(canEditLabel(row({ status: 'import' }))).toBe(true);
    expect(canEditLabel(row({ status: 'skipped' }))).toBe(true);
  });

  it.each(['third_party_missing', 'third_party_too_long'] as const)(
    'allows an invalid row whose problem is its third party (%s)',
    (reason) => {
      expect(canEditLabel(row({ status: 'invalid', reason }))).toBe(true);
    },
  );

  it('refuses an invalid row whose problem a label cannot fix', () => {
    expect(canEditLabel(row({ status: 'invalid', reason: 'date_invalid' }))).toBe(false);
    expect(canEditLabel(row({ status: 'invalid', reason: null }))).toBe(false);
  });
});

describe('canReconcileRecorded', () => {
  it('is true for a skipped row whose operation is not reconciled', () => {
    expect(canReconcileRecorded(row({ status: 'skipped', recorded: recorded(false) }))).toBe(true);
  });

  it('is false once the operation is reconciled, without one, or for a row to import', () => {
    expect(canReconcileRecorded(row({ status: 'skipped', recorded: recorded(true) }))).toBe(false);
    expect(canReconcileRecorded(row({ status: 'skipped', recorded: null }))).toBe(false);
    expect(canReconcileRecorded(row({ status: 'import', recorded: recorded(false) }))).toBe(false);
  });
});

describe('willImport', () => {
  it('imports the rows to import, and the skipped rows included', () => {
    const draft = { ...INITIAL_DRAFT, included: new Set([2, 3]) };

    expect(willImport(draft, row({ line: 1, status: 'import' }))).toBe(true);
    expect(willImport(draft, row({ line: 2, status: 'skipped' }))).toBe(true);
    expect(willImport(draft, row({ line: 4, status: 'skipped' }))).toBe(false);
    expect(willImport(draft, row({ line: 3, status: 'invalid' }))).toBe(false);
  });
});

describe('isUncategorized', () => {
  it('flags the rows to import without a category, not the invalid ones', () => {
    const draft = INITIAL_DRAFT;
    const categorized = edits({ 1: 'cat-food' });

    expect(isUncategorized(draft, row({ line: 3, status: 'invalid' }), categorized)).toBe(false);
    expect(isUncategorized(draft, row({ line: 1 }), categorized)).toBe(false);
    expect(isUncategorized(draft, row({ line: 2 }), categorized)).toBe(true);
  });

  it('leaves out a skipped row, until the Member includes it', () => {
    const skipped = row({ line: 2, status: 'skipped' });

    expect(isUncategorized(INITIAL_DRAFT, skipped, edits())).toBe(false);
    expect(isUncategorized(toggleIncluded(INITIAL_DRAFT, 2), skipped, edits())).toBe(true);
  });
});

describe('reconciliation', () => {
  const rows = [credit(1, 50_000), reconcilable(2), reconcilable(4), credit(5, 1, 'skipped')];

  it('reconciles every recorded operation by default, and none when the Member unticks it', () => {
    const draft = draftOf(rows);

    expect(reconcileLines(draft)).toEqual([2, 4]);
    expect(reconcileCount(draft)).toBe(2);
    expect(reconcileLines(chooseReconcile(draft, false))).toEqual([]);
  });

  it('excludes a row, and takes it back', () => {
    const excluded = toggleReconcileRecorded(draftOf(rows), 2);

    expect(reconcilesRecorded(excluded, 2)).toBe(false);
    expect(reconcileLines(excluded)).toEqual([4]);
    expect(reconcileLines(toggleReconcileRecorded(excluded, 2))).toEqual([2, 4]);
  });

  it('includes a row when the whole file is not reconciled', () => {
    const draft = toggleReconcileRecorded(chooseReconcile(draftOf(rows), false), 4);

    expect(reconcilesRecorded(draft, 2)).toBe(false);
    expect(reconcileLines(draft)).toEqual([4]);
  });

  it('lets a new choice for the whole file replace the choices made row by row', () => {
    const draft = chooseReconcile(toggleReconcileRecorded(draftOf(rows), 2), true);

    expect(draft.recordedOverrides.size).toBe(0);
    expect(reconcileLines(draft)).toEqual([2, 4]);
  });

  it('imports a row included anyway instead of reconciling it', () => {
    expect(reconcileLines(toggleIncluded(draftOf(rows), 2))).toEqual([4]);
  });

  it('reconciles nothing without a preview', () => {
    expect(reconcileLines(INITIAL_DRAFT)).toEqual([]);
  });
});

describe('toImportCount', () => {
  it('counts the rows to import and the skipped rows included', () => {
    const draft = draftOf([credit(1, 1), credit(2, 1, 'skipped')]);

    expect(toImportCount(draft)).toBe(1);
    expect(toImportCount(toggleIncluded(draft, 2))).toBe(2);
    expect(toImportCount(toggleIncluded(toggleIncluded(draft, 2), 2))).toBe(1);
    expect(toImportCount(INITIAL_DRAFT)).toBe(0);
  });
});

describe('onNewPreview', () => {
  const first = [credit(1, 1), reconcilable(2), reconcilable(3)];
  const decided = toggleReconcileRecorded(
    toggleReconcileRecorded(toggleIncluded(toggleIncluded(draftOf(first), 2), 3), 2),
    3,
  );

  it('keeps the choices that still apply when the view is kept', () => {
    // Line 2 stays a reconcilable skipped row; line 3 is now to import.
    const next = previewOf([credit(1, 1), reconcilable(2), credit(3, 1)]);
    const draft = onNewPreview(decided, next, true);

    expect(draft.preview).toBe(next);
    expect([...draft.included]).toEqual([2]);
    expect([...draft.recordedOverrides]).toEqual([[2, false]]);
  });

  it('forgets an override once the recorded operation is reconciled already', () => {
    const next = previewOf([
      credit(1, 1),
      row({ line: 2, status: 'skipped', recorded: recorded(true) }),
    ]);

    expect(onNewPreview(decided, next, true).recordedOverrides.size).toBe(0);
  });

  it('starts the row choices over otherwise, and keeps the file-wide ones', () => {
    const accepted = { ...chooseReconcile(decided, false), acceptMismatch: true };
    const draft = onNewPreview(accepted, previewOf(first), false);

    expect(draft.included.size).toBe(0);
    expect(draft.recordedOverrides.size).toBe(0);
    expect(draft.reconcileImported).toBe(false);
    expect(draft.acceptMismatch).toBe(true);
  });
});

describe('onNewUpload', () => {
  it('starts the draft over, keeping the whole-file reconcile choice', () => {
    const draft = {
      ...toggleIncluded(chooseReconcile(draftOf([reconcilable(2)]), false), 2),
      acceptMismatch: true,
    };

    expect(onNewUpload(draft)).toEqual({ ...INITIAL_DRAFT, reconcileImported: false });
  });
});

describe('projectBalances', () => {
  it('has nothing to project without a preview', () => {
    expect(projectBalances(INITIAL_DRAFT)).toBeNull();
  });

  it('keeps the figures of an account when no row is imported', () => {
    expect(projectBalances(draftOf([]))).toEqual({
      balance: 1_000_000,
      reconciledBalance: 600_000,
    });
  });

  it('adds credits and takes debits of the rows to import, reconciled as the file is', () => {
    const draft = draftOf([credit(1, 502_500), debit(2, 100_000)]);

    expect(projectBalances(draft)).toEqual({ balance: 1_402_500, reconciledBalance: 1_002_500 });
    expect(projectBalances(chooseReconcile(draft, false))).toEqual({
      balance: 1_402_500,
      reconciledBalance: 600_000,
    });
  });

  it('ignores invalid rows and skipped rows nobody picked', () => {
    const draft = draftOf([
      row({ line: 1, status: 'invalid', amount: null }),
      credit(2, 200_000, 'skipped'),
    ]);

    expect(projectBalances(draft)).toEqual({ balance: 1_000_000, reconciledBalance: 600_000 });
  });

  it('imports a skipped row chosen anyway', () => {
    const draft = toggleIncluded(draftOf([debit(1, 50_000, 'skipped')]), 1);

    expect(projectBalances(draft)).toEqual({ balance: 950_000, reconciledBalance: 550_000 });
  });

  it('reconciles the recorded operations chosen, without moving the balance', () => {
    const draft = draftOf([
      reconcilable(1, 200_000),
      row({ line: 2, status: 'skipped', type: 'debit', amount: 40_000, recorded: recorded(false) }),
    ]);

    expect(projectBalances(draft)).toEqual({ balance: 1_000_000, reconciledBalance: 760_000 });
    expect(projectBalances(toggleReconcileRecorded(draft, 1))).toEqual({
      balance: 1_000_000,
      reconciledBalance: 560_000,
    });
  });
});

describe('accountMismatch', () => {
  it.each([
    ['different', true],
    ['elsewhere', true],
    ['same', false],
    ['unknown', false],
  ] as const)('is %s → %s', (accountCheck, expected) => {
    const draft = {
      ...INITIAL_DRAFT,
      preview: previewOf([], { statement: { accountCheck } as Preview['statement'] }),
    };
    expect(accountMismatch(draft)).toBe(expected);
  });

  it('is false without a preview', () => {
    expect(accountMismatch(INITIAL_DRAFT)).toBe(false);
  });
});

describe('confirmBlocker', () => {
  const mismatched = (rows: PreviewRow[]) => ({
    ...INITIAL_DRAFT,
    preview: previewOf(rows, {
      statement: { accountCheck: 'different' } as Preview['statement'],
    }),
  });

  it('blocks a draft that would import and reconcile nothing', () => {
    expect(confirmBlocker(INITIAL_DRAFT)).toBe('nothing');
    expect(confirmBlocker(draftOf([credit(1, 1, 'skipped'), row({ status: 'invalid' })]))).toBe(
      'nothing',
    );
    expect(confirmBlocker(toggleReconcileRecorded(draftOf([reconcilable(2)]), 2))).toBe('nothing');
    expect(confirmBlocker(mismatched([]))).toBe('nothing');
  });

  it('lets a draft through that only reconciles', () => {
    expect(confirmBlocker(draftOf([reconcilable(2)]))).toBeNull();
  });

  it('blocks a statement from another account until the Member accepts it', () => {
    const draft = mismatched([credit(1, 1)]);

    expect(confirmBlocker(draft)).toBe('mismatch');
    expect(confirmBlocker({ ...draft, acceptMismatch: true })).toBeNull();
  });
});

describe('confirmFields', () => {
  it('sends the revision, the rows included, and what to reconcile', () => {
    const draft = toggleIncluded(draftOf([credit(1, 1), reconcilable(2), reconcilable(4)]), 4);

    expect(confirmFields(draft)).toEqual({
      revision: 'r1',
      includedLines: [4],
      reconcile: true,
      reconcileLines: [2],
      acceptAccountMismatch: false,
    });
  });

  it('sends the acceptance only for a statement that seems to come from another account', () => {
    const fits = { ...draftOf([credit(1, 1)]), acceptMismatch: true };
    const mismatched = {
      ...fits,
      preview: previewOf([credit(1, 1)], {
        statement: { accountCheck: 'elsewhere' } as Preview['statement'],
      }),
    };

    expect(confirmFields(fits).acceptAccountMismatch).toBe(false);
    expect(confirmFields(mismatched).acceptAccountMismatch).toBe(true);
  });

  it('refuses a draft without a preview', () => {
    expect(() => confirmFields(INITIAL_DRAFT)).toThrow();
  });
});

describe('touchedAccounts', () => {
  it('names the account and the other account of each transfer imported, once', () => {
    const draft = toggleIncluded(
      draftOf([credit(1, 1), credit(2, 1), credit(3, 1, 'skipped'), credit(4, 1, 'skipped')]),
      3,
    );
    const transfers = edits({}, { 1: 'a2', 2: 'a2', 3: 'a3', 4: 'a4' });

    expect(touchedAccounts(draft, 'a1', transfers)).toEqual(['a1', 'a2', 'a3']);
  });

  it('names only the account without a preview', () => {
    expect(touchedAccounts(INITIAL_DRAFT, 'a1', edits())).toEqual(['a1']);
  });
});
