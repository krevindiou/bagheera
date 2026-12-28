import type { QueryClient } from '@tanstack/vue-query';

// Every query key comes from here: a typo in a literal key silently skips
// invalidation. Paged/ranged entries expose an `.all(...)` prefix, since
// invalidateQueries matches by prefix and should clear every page.
export const queryKeys = {
  accounts: ['accounts'] as const,
  banks: ['banks'] as const,
  categories: ['categories'] as const,
  paymentMethods: ['payment-methods'] as const,

  dashboard: {
    all: ['dashboard'] as const,
    range: (range: string) => ['dashboard', range] as const,
  },
  chart: {
    everyAccount: ['chart'] as const,
    all: (accountId: string) => ['chart', accountId] as const,
    range: (accountId: string, range: string) => ['chart', accountId, range] as const,
  },
  operations: {
    everyAccount: ['operations'] as const,
    all: (accountId: string) => ['operations', accountId] as const,
    page: (accountId: string, page: number, pageSize: number) =>
      ['operations', accountId, page, pageSize] as const,
  },
  schedulers: {
    everyAccount: ['schedulers'] as const,
    all: (accountId: string) => ['schedulers', accountId] as const,
    page: (accountId: string, page: number, pageSize: number) =>
      ['schedulers', accountId, page, pageSize] as const,
  },

  webauthnCredentials: ['webauthn-credentials'] as const,
  sessions: ['sessions'] as const,
  labelCorrections: ['label-corrections'] as const,
  operationTags: ['operation-tags'] as const,

  reports: ['reports'] as const,
  // `null` while no report is shown (the query is disabled meanwhile).
  reportResult: (reportId: string | null) => ['report-result', reportId] as const,
  reportResultAll: ['report-result'] as const,
  // Keyed on the unsaved definition, so going back to one reads the cache.
  reportPreview: (definition: unknown) => ['report-preview', definition] as const,
  reportPreviewAll: ['report-preview'] as const,
  reportOperations: (
    reportId: string,
    filter: { currency: string; bucket: string; kind?: string } | null,
    page: number,
    pageSize: number,
  ) =>
    [
      'report-operations',
      reportId,
      filter?.currency ?? null,
      filter?.bucket ?? null,
      filter?.kind ?? null,
      page,
      pageSize,
    ] as const,
  reportOperationsAll: ['report-operations'] as const,
} as const;

// Every query that can change when a report changes: the list, the results
// and previews computed from its settings, and the operations behind its
// bars. Those sit under their own keys, so invalidating the list alone
// leaves an open report showing what it computed from the old settings.
export function invalidateReportData(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.reports }),
    queryClient.invalidateQueries({ queryKey: queryKeys.reportResultAll }),
    queryClient.invalidateQueries({ queryKey: queryKeys.reportPreviewAll }),
    queryClient.invalidateQueries({ queryKey: queryKeys.reportOperationsAll }),
  ]);
}

// Every query that can change when an account's operations change (direct
// edits, batch actions, or scheduler-generated operations) — one call site
// per caller instead of each one hand-listing the same keys.
export function invalidateAccountData(queryClient: QueryClient, accountId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.operations.all(accountId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.chart.all(accountId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.accounts }),
    queryClient.invalidateQueries({ queryKey: queryKeys.operationTags }),
    queryClient.invalidateQueries({ queryKey: queryKeys.reportResultAll }),
    queryClient.invalidateQueries({ queryKey: queryKeys.reportPreviewAll }),
    queryClient.invalidateQueries({ queryKey: queryKeys.reportOperationsAll }),
  ]);
}
