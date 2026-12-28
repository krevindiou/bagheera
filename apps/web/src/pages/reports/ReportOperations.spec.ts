import { toMinorUnits as m } from '@bagheera/money';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createQuerySerializer } from 'openapi-fetch';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../../api/client';
import PagerNav from '../../components/PagerNav.vue';
import ReportOperations from './ReportOperations.vue';

const apiClient = asMockedApiClient(realApiClient);

const operation = {
  id: 'o1',
  accountId: 'a1',
  schedulerId: null,
  transferOperationId: null,
  transferAccountId: null,
  categoryId: null,
  paymentMethodId: 'pm',
  thirdParty: 'Air France',
  sourceLabel: null,
  bankReference: null,
  debit: m(642),
  credit: null,
  valueDate: '2025-07-02',
  reconciled: false,
  notes: '',
  tags: [],
  createdAt: '2025-07-02T00:00:00Z',
  updatedAt: '2025-07-02T00:00:00Z',
};

function ok(data: unknown) {
  return { data, error: undefined, response: new Response(null, { status: 200 }) };
}

function operationCalls() {
  return apiClient.GET.mock.calls
    .filter(([path]) => path === '/reports/{id}/operations')
    .map(([, init]) => (init as { params: { query: Record<string, unknown> } }).params.query);
}

async function mountList(filter: Record<string, unknown> | null) {
  const wrapper = mount(ReportOperations, {
    ...withGlobalPlugins(),
    props: { reportId: 'r1', filter: filter as never },
  });
  await flushPromises();
  return wrapper;
}

describe('ReportOperations', () => {
  beforeEach(() => {
    localStorage.clear();
    apiClient.GET.mockReset();
    apiClient.GET.mockImplementation(async (path: string) =>
      path === '/reports/{id}/operations'
        ? ok({ items: [operation], total: 45, page: 1, pageSize: 20 })
        : path === '/accounts'
          ? ok([{ id: 'a1', currency: 'EUR' }])
          : ok([]),
    );
  });

  it('lists every operation of the report without a filter', async () => {
    const wrapper = await mountList(null);
    expect(operationCalls()).toEqual([{ page: 1, pageSize: 20 }]);
    const rows = wrapper.findAll('[data-testid="operation-row"]');
    expect(rows).toHaveLength(1);
    expect(rows[0].text()).toContain('Air France');
    expect(rows[0].text()).toContain('−€642.00');
    expect(wrapper.find('[data-testid="report-operations-filter"]').exists()).toBe(false);
  });

  it('reads the operations again when shown again, however recent the last read', async () => {
    const plugins = withGlobalPlugins();
    plugins.queryClient.setDefaultOptions({ queries: { retry: false, staleTime: 30_000 } });
    const options = { ...plugins, props: { reportId: 'r1', filter: null } };
    const first = mount(ReportOperations, options);
    await flushPromises();
    first.unmount();
    const second = mount(ReportOperations, options);
    await flushPromises();
    expect(operationCalls()).toHaveLength(2);
    second.unmount();
    plugins.queryClient.clear();
  });

  it('requests the bucket and currency of the filter, and its kind for a breakdown', async () => {
    await mountList({ currency: 'EUR', bucket: 'c1', kind: 'item', label: 'Housing' });
    expect(operationCalls()).toEqual([
      { page: 1, pageSize: 20, currency: 'EUR', bucket: 'c1', kind: 'item' },
    ]);
  });

  it('requests the operations with no third party as an empty item bucket', async () => {
    await mountList({ currency: 'EUR', bucket: '', kind: 'item', label: 'No third party' });
    const [query] = operationCalls();
    expect(query).toEqual({ page: 1, pageSize: 20, currency: 'EUR', bucket: '', kind: 'item' });
    // openapi-fetch drops only undefined and null, so the empty key reaches the API.
    expect(createQuerySerializer()(query)).toBe(
      'page=1&pageSize=20&currency=EUR&bucket=&kind=item',
    );
  });

  it('shows the filter and clears it with Show all', async () => {
    const wrapper = await mountList({ currency: 'EUR', bucket: '2025-01-01', label: '2025' });
    const chip = wrapper.get('[data-testid="report-operations-filter"]');
    expect(chip.text()).toContain('Filtered: 2025');
    // The theme's accent pill: a bare .badge drew white text on no fill.
    expect(chip.get('.pill.pill-accent').text()).toBe('Filtered: 2025');
    await chip.get('button').trigger('click');
    expect(wrapper.emitted('clear')).toHaveLength(1);
  });

  it('goes back to page 1 on a new filter', async () => {
    const wrapper = await mountList({ currency: 'EUR', bucket: '2025-01-01', label: '2025' });
    wrapper.getComponent(PagerNav).vm.$emit('update:page', 2);
    await flushPromises();
    await wrapper.setProps({ filter: { currency: 'EUR', bucket: '2024-01-01', label: '2024' } });
    await flushPromises();
    expect(operationCalls().map((query) => [query.bucket, query.page])).toEqual([
      ['2025-01-01', 1],
      ['2025-01-01', 2],
      ['2024-01-01', 1],
    ]);
  });

  it("names the operation's category, and takes the filter's currency for an unknown account", async () => {
    apiClient.GET.mockImplementation(async (path: string) =>
      path === '/reports/{id}/operations'
        ? ok({
            items: [{ ...operation, accountId: 'gone', categoryId: 'c2' }],
            total: 1,
            page: 1,
            pageSize: 20,
          })
        : path === '/reference-data/categories'
          ? ok([
              { id: 'c1', parentId: null, type: 'debit', name: 'Food' },
              { id: 'c2', parentId: 'c1', type: 'debit', name: 'Groceries' },
            ])
          : ok([]),
    );
    const row = (await mountList({ currency: 'USD', bucket: 'c2', kind: 'item', label: 'x' })).get(
      '[data-testid="operation-row"]',
    );
    expect(row.text()).toContain('Food › Groceries');
    expect(row.text()).toContain('−$642.00');
  });

  it('shows an amount without a currency when neither the account nor a filter gives one', async () => {
    apiClient.GET.mockImplementation(async (path: string) =>
      path === '/reports/{id}/operations'
        ? ok({ items: [{ ...operation, accountId: 'gone' }], total: 1, page: 1, pageSize: 20 })
        : ok([]),
    );
    const row = (await mountList(null)).get('[data-testid="operation-row"]');
    expect(row.text()).toContain('642.00');
    expect(row.text()).not.toContain('€');
  });

  it('says when the operations could not be read', async () => {
    apiClient.GET.mockImplementation(async (path: string) =>
      path === '/reports/{id}/operations'
        ? {
            data: undefined,
            error: { message: 'down' },
            response: new Response(null, { status: 500 }),
          }
        : ok([]),
    );
    const wrapper = await mountList(null);
    expect(wrapper.text()).toContain("Couldn't load this. Please try again.");
  });

  it('says so when no operation matches', async () => {
    apiClient.GET.mockImplementation(async (path: string) =>
      path === '/reports/{id}/operations'
        ? ok({ items: [], total: 0, page: 1, pageSize: 20 })
        : ok([]),
    );
    const wrapper = await mountList(null);
    expect(wrapper.text()).toContain('No operations match this report.');
  });
});
