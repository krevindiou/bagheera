import { IMPORT_LIMITS } from '@bagheera/reference-data';
import { useQueryClient } from '@tanstack/vue-query';
import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { apiClient } from '../../api/client';
import { errorMessage } from '../../api/errorMessage';
import { invalidateAccountData, queryKeys } from '../../api/queryKeys';
import { useToast } from '../../composables/useToast';
import type { CsvMapping } from './csvMapping';
import type { PreviewRow, Upload } from './import.types';
import { importDoneMessage } from './importDoneMessage';
import * as importDraft from './importDraft';
import type { ImportChoices } from './useImportChoices';

/**
 * The course of one import on the server: the file uploaded, its preview as
 * the Member's choices change it, the confirmation, and the release of what the
 * server holds. It holds the import draft (`importDraft.ts`), the Member's
 * decision on the file as a whole, and turns it into requests, toasts and
 * navigation; the draft's rules live in that module.
 */
export function useImportSession(accountId: Readonly<Ref<string>>, choices: ImportChoices) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { t } = useI18n();

  const upload = ref<Upload | null>(null);
  // The import the server still holds for this page, released when the Member
  // replaces it, cancels or leaves.
  let heldImportId: string | null = null;
  const draft = ref<importDraft.ImportDraft>(importDraft.INITIAL_DRAFT);
  const preview = computed(() => draft.value.preview);
  const uploading = ref(false);
  const previewing = ref(false);
  const confirming = ref(false);
  const fileName = ref<string | null>(null);
  // What the live region says after the file is read or the preview changes.
  const announcement = ref('');
  // Changes when a new file or a new preview starts the view over.
  const viewReset = ref(0);

  // Picking or leaving a transfer method can move a row between the rows to
  // import and the skipped ones: show where it now stands.
  watch(choices.placeChanges, () => {
    if (preview.value) void runPreview(true);
  });

  function fail(error: unknown) {
    toast.push(errorMessage(error) ?? t('operations.genericError'), 'error');
  }

  // 404 import_not_found: the held file expired or was replaced.
  function handleFailure(error: unknown, response: Response) {
    if (
      response.status === 404 &&
      (error as { code?: string } | undefined)?.code === 'import_not_found'
    ) {
      upload.value = null;
      draft.value = { ...draft.value, preview: null };
      heldImportId = null;
    }
    fail(error);
    // The operations behind the preview changed: nothing was imported, so show
    // the preview as it now stands.
    if (
      response.status === 409 &&
      (error as { code?: string } | undefined)?.code === 'import_preview_stale'
    ) {
      void runPreview(true);
    }
  }

  // Best effort: a hold the server is not told about expires by itself.
  function release() {
    const importId = heldImportId;
    if (importId === null) return;
    heldImportId = null;
    apiClient
      .DELETE('/operations/import/{importId}', { params: { path: { importId } } })
      .catch(() => undefined);
  }

  // Moves on when the import starts over or the page is left: an answer asked
  // for before then no longer has this view to act on. A count, as the address
  // alone would not tell a left page, or an account left and come back to.
  let visit = 0;

  onBeforeUnmount(() => {
    visit++;
    release();
  });

  // The page stays mounted when the address moves to another account (the
  // top bar, the menu, Back): a file read for one account never goes on to
  // another, so the import starts over.
  function startOver() {
    visit++;
    release();
    previewRun++;
    upload.value = null;
    fileName.value = null;
    draft.value = importDraft.INITIAL_DRAFT;
    choices.reset();
    viewReset.value++;
  }
  watch(accountId, startOver);

  // A CSV file goes with its mapping; an OFX file without one.
  async function uploadFile(file: File, mapping?: CsvMapping) {
    if (uploading.value) return;
    if (file.size > IMPORT_LIMITS.MAX_FILE_BYTES) {
      toast.push(t('errors.import_file_too_large'), 'error');
      return;
    }

    uploading.value = true;
    const forAccount = accountId.value;
    try {
      const { data, error, response } = await apiClient.POST('/operations/import', {
        body: { accountId: accountId.value, file: file as unknown as string, ...mapping },
        bodySerializer: (body) => {
          const formData = new FormData();
          formData.append('accountId', body.accountId);
          if (mapping) {
            for (const [name, value] of Object.entries(mapping)) {
              formData.append(name, String(value));
            }
          }
          formData.append('file', body.file as unknown as Blob, file.name);
          return formData;
        },
      });
      if (!response.ok || !data) {
        fail(error);
        return;
      }
      if (accountId.value !== forAccount) {
        // Read for an account the page has left: let it go.
        heldImportId = data.importId;
        release();
        return;
      }
      release();
      heldImportId = data.importId;
      upload.value = data;
      fileName.value = file.name;
      draft.value = importDraft.onNewUpload(draft.value);
      choices.reset();
      viewReset.value++;
      announcement.value = t(
        'operations.import.preview.announceRead',
        { count: data.rowCount },
        data.rowCount,
      );
    } finally {
      uploading.value = false;
    }
    await runPreview();
  }

  let previewRun = 0;

  // `keepView` re-runs the preview after label changes without leaving the
  // page the Member is on or forgetting the skipped rows they included.
  async function runPreview(keepView = false) {
    if (!upload.value) return;
    const key = choices.labelChangesKey.value;
    // A newer request wins: an older answer arriving later is dropped.
    const run = ++previewRun;
    previewing.value = true;
    try {
      const { data, error, response } = await apiClient.POST(
        '/operations/import/{importId}/preview',
        {
          params: { path: { importId: upload.value.importId } },
          body: choices.changes.value,
        },
      );
      if (run !== previewRun) return;
      if (!response.ok || !data) {
        handleFailure(error, response);
        return;
      }
      draft.value = importDraft.onNewPreview(draft.value, data, keepView);
      if (!keepView) viewReset.value++;
      choices.markLabelsApplied(key);
      announcement.value = t('operations.import.preview.announceUpdated', {
        imported: data.importCount,
        skipped: data.skippedCount,
        invalid: data.invalidCount,
      });
    } finally {
      if (run === previewRun) previewing.value = false;
    }
  }

  // A label change takes effect at once: the preview is worked out again.
  function keepLabel(row: PreviewRow, change: { thirdParty: string; remember: boolean }) {
    choices.keepLabel(row, change);
    if (choices.labelChangesPending.value) void runPreview(true);
  }

  // Tries again the label changes a preview could not apply.
  function retryLabels() {
    void runPreview(true);
  }

  const toImportCount = computed(() => importDraft.toImportCount(draft.value));
  const reconcileCount = computed(() => importDraft.reconcileCount(draft.value));
  // The account's balances once the confirmation runs with the choices made.
  const accountAfter = computed(() => importDraft.projectBalances(draft.value));
  const confirmBlocker = computed(() => importDraft.confirmBlocker(draft.value));
  const canConfirm = computed(
    () =>
      upload.value !== null &&
      preview.value !== null &&
      confirmBlocker.value === null &&
      !choices.labelChangesPending.value &&
      !previewing.value &&
      !confirming.value,
  );

  const reconcileImported = computed({
    get: () => draft.value.reconcileImported,
    set: (value: boolean) => {
      draft.value = importDraft.chooseReconcile(draft.value, value);
    },
  });
  const acceptMismatch = computed({
    get: () => draft.value.acceptMismatch,
    set: (value: boolean) => {
      draft.value = { ...draft.value, acceptMismatch: value };
    },
  });

  function reconcilesRecorded(line: number): boolean {
    return importDraft.reconcilesRecorded(draft.value, line);
  }

  function toggleReconcileRecorded(line: number) {
    draft.value = importDraft.toggleReconcileRecorded(draft.value, line);
  }

  function toggleIncluded(line: number) {
    draft.value = importDraft.toggleIncluded(draft.value, line);
  }

  async function confirmImport() {
    const importId = upload.value?.importId;
    if (!importId || !canConfirm.value) return;
    confirming.value = true;
    const forAccount = accountId.value;
    const forVisit = visit;
    // The other account of each transfer imported gets its mirror, whether the
    // Member picked it or it was suggested. Taken now: a pick made while the
    // request runs changes the draft, not what was sent.
    const touched = importDraft.touchedAccounts(draft.value, forAccount, choices.rowEdits);
    try {
      const { data, error, response } = await apiClient.POST(
        '/operations/import/{importId}/confirm',
        {
          params: { path: { importId } },
          body: { ...importDraft.confirmFields(draft.value), ...choices.changes.value },
        },
      );
      if (!response.ok || !data) {
        // Once moved on, the preview and the held file are another import's.
        if (visit === forVisit) handleFailure(error, response);
        else fail(error);
        return;
      }
      // The confirmation released it on the server.
      if (visit === forVisit) heldImportId = null;
      toast.push(importDoneMessage(t, data), 'success');
      await Promise.all([
        ...touched.map((id) => invalidateAccountData(queryClient, id)),
        data.rememberedCount > 0
          ? queryClient.invalidateQueries({ queryKey: queryKeys.labelCorrections })
          : undefined,
      ]);
      // Never pull the Member back from where they have gone since.
      if (visit !== forVisit) return;
      await router.push({ name: 'operations', params: { accountId: forAccount } });
    } finally {
      confirming.value = false;
    }
  }

  async function cancel() {
    release();
    await router.push({ name: 'operations', params: { accountId: accountId.value } });
  }

  return {
    upload,
    draft: computed(() => draft.value),
    preview,
    uploading,
    previewing,
    fileName,
    reconcileImported,
    acceptMismatch,
    announcement,
    viewReset,
    toImportCount,
    reconcileCount,
    accountAfter,
    confirmBlocker,
    canConfirm,
    reconcilesRecorded,
    uploadFile,
    keepLabel,
    retryLabels,
    confirmImport,
    cancel,
    toggleIncluded,
    toggleReconcileRecorded,
  };
}
