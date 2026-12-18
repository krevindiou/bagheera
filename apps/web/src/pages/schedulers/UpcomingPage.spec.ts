import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { submitAndSettle } from '../../test-support/submitAndSettle';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../../api/client';
import { useConfirm } from '../../composables/useConfirm';
import { PAYMENT_METHOD_ID } from '../../domain/referenceData';
import type { Account, Bank } from '../accounts/accounts.types';
import type { Scheduler } from './schedulers.types';
import UpcomingPage from './UpcomingPage.vue';

const apiClient = asMockedApiClient(realApiClient);

const ok = (data: unknown) => ({ data, error: undefined, response: new Response() });

const bank: Bank = { id: 'b1', name: 'Chase', closed: false, deleted: false };
const checking: Account = {
  id: 'a1',
  bankId: 'b1',
  name: 'Checking',
  currency: 'EUR',
  closed: false,
  deleted: false,
};
const savings: Account = { ...checking, id: 'a2', name: 'Savings', currency: 'USD' };

function scheduler(id: string, accountId: string, over: Partial<Scheduler> = {}): Scheduler {
  return {
    id,
    accountId,
    frequencyUnit: 'month',
    frequencyValue: 1,
    transferAccountId: null,
    categoryId: null,
    paymentMethodId: PAYMENT_METHOD_ID.CHECK_DEBIT,
    thirdParty: id,
    debit: 1000_0000,
    credit: null,
    valueDate: '2026-01-01',
    reconciled: false,
    notes: '',
    limitDate: null,
    active: true,
    nextOccurrence: null,
    ...over,
  };
}

function serve(byAccount: Record<string, Scheduler[]>, failSchedulers = false) {
  apiClient.GET.mockImplementation(
    async (path: string, init?: { params?: { query?: Record<string, unknown> } }) => {
      if (path === '/accounts') return ok([checking, savings]);
      if (path === '/banks') return ok([bank]);
      if (path === '/reference-data/payment-methods') {
        return ok([{ id: PAYMENT_METHOD_ID.CHECK_DEBIT, name: 'Check', type: 'debit' }]);
      }
      if (path === '/schedulers') {
        if (failSchedulers) {
          return { data: undefined, error: {}, response: new Response(null, { status: 500 }) };
        }
        const items = byAccount[String(init?.params?.query?.accountId)] ?? [];
        return ok({ items, total: items.length, page: 1, pageSize: 100 });
      }
      return ok([]);
    },
  );
}

let wrapper: VueWrapper | undefined;

async function mountPage() {
  const stub = { template: '<div />' };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/upcoming', name: 'upcoming', component: UpcomingPage },
      { path: '/operations', name: 'operations-home', component: stub },
    ],
  });
  await router.push('/upcoming');
  wrapper = mount({ template: '<router-view />' }, withGlobalPlugins(router));
  await flushPromises();
  return wrapper;
}

const text = (w: VueWrapper, testid: string) =>
  w.findAll(`[data-testid="${testid}"]`).map((e) => e.text().replace(/\s+/g, ' ').trim());

describe('UpcomingPage', () => {
  beforeEach(() => {
    apiClient.GET.mockReset();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    wrapper?.unmount();
    wrapper = undefined;
  });

  it('groups the scheduled operations of every account under their headings', async () => {
    serve({
      a1: [
        scheduler('Rent', 'a1', { nextOccurrence: '2026-12-18' }),
        scheduler('Gym', 'a1', { active: false }),
      ],
      a2: [scheduler('Phone', 'a2', { nextOccurrence: '2027-01-04' })],
    });
    const page = await mountPage();

    expect(page.findAll('section h2').map((h) => h.text())).toEqual([
      'This week',
      'Later',
      'Paused or ended',
    ]);
    expect(
      page.findAll('[data-testid="upcoming-row"] .upcoming-third-party').map((e) => e.text()),
    ).toEqual(['Rent', 'Phone', 'Gym']);
  });

  it('shows a transfer from one account to the other, and each amount in its currency', async () => {
    serve({
      a1: [scheduler('Saving', 'a1', { nextOccurrence: '2026-12-18', transferAccountId: 'a2' })],
      a2: [
        scheduler('Refund', 'a2', {
          nextOccurrence: '2026-12-19',
          debit: null,
          credit: 5_0000,
          transferAccountId: 'a1',
        }),
      ],
    });
    const page = await mountPage();

    const [saving, refund] = text(page, 'upcoming-row');
    expect(saving).toContain('Checking → Savings');
    expect(saving).toContain('−€1,000.00');
    expect(refund).toContain('Checking → Savings');
    expect(refund).toContain('+$5.00');
  });

  it('gives the year of a date outside this one', async () => {
    serve({
      a1: [
        scheduler('Rent', 'a1', { nextOccurrence: '2026-12-18' }),
        scheduler('Insurance', 'a1', { nextOccurrence: '2027-12-18' }),
      ],
    });
    const page = await mountPage();
    const dates = page.findAll('.upcoming-when').map((e) => e.text());
    expect(dates[0]).not.toContain('2026');
    expect(dates[1]).toContain('2027');
  });

  it('opens the scheduled operation in its dialog', async () => {
    serve({ a1: [scheduler('Rent', 'a1', { nextOccurrence: '2026-12-18' })] });
    const page = await mountPage();

    await page.get('[data-testid="upcoming-row"]').trigger('click');
    await flushPromises();
    expect(page.get('[role="dialog"]').text()).toContain('Edit scheduled operation');
    expect(page.get<HTMLInputElement>('#scheduler-third-party').element.value).toBe('Rent');
  });

  it('refreshes the list once the scheduled operation is saved, and closes on cancel', async () => {
    serve({ a1: [scheduler('Rent', 'a1', { nextOccurrence: '2026-12-18' })] });
    apiClient.PATCH.mockResolvedValue(ok({}));
    const page = await mountPage();
    const reads = () => apiClient.GET.mock.calls.filter(([path]) => path === '/schedulers').length;

    await page.get('[data-testid="upcoming-row"]').trigger('click');
    await flushPromises();
    await page.get('[data-testid="dialog-cancel"]').trigger('click');
    await flushPromises();
    expect(page.find('[role="dialog"]').exists()).toBe(false);

    const before = reads();
    await page.get('[data-testid="upcoming-row"]').trigger('click');
    await flushPromises();
    await submitAndSettle(page);
    expect(page.find('[role="dialog"]').exists()).toBe(false);
    expect(reads()).toBeGreaterThan(before);
  });

  it('closes and refreshes once the scheduled operation is deleted', async () => {
    serve({ a1: [scheduler('Rent', 'a1', { nextOccurrence: '2026-12-18' })] });
    apiClient.DELETE.mockResolvedValue(ok({}));
    const page = await mountPage();

    await page.get('[data-testid="upcoming-row"]').trigger('click');
    await flushPromises();
    const remove = page
      .findAll('[role="dialog"] button')
      .find((button) => button.text() === 'Delete');
    await remove!.trigger('click');
    await flushPromises();
    useConfirm().settle(true);
    await flushPromises();

    expect(apiClient.DELETE).toHaveBeenCalled();
    expect(page.find('[role="dialog"]').exists()).toBe(false);
  });

  it('says a transfer to an account no longer in use is on hold', async () => {
    serve({
      a1: [scheduler('Saving', 'a1', { nextOccurrence: '2026-10-01', transferAccountId: 'a9' })],
    });
    const page = await mountPage();
    expect(page.findAll('section h2').map((e) => e.text())).toEqual(['Paused or ended']);
    expect(page.get('.upcoming-when').text()).toBe('On hold');
  });

  it('tells an ended scheduled operation from a paused one, and orders a same day by name', async () => {
    serve({
      a1: [
        scheduler('Zoo', 'a1', { nextOccurrence: '2026-12-18' }),
        scheduler('Art', 'a1', { nextOccurrence: '2026-12-18' }),
        scheduler('Old', 'a1', { active: true }),
        scheduler('Gym', 'a1', { active: false }),
      ],
    });
    const page = await mountPage();
    expect(text(page, 'upcoming-row')[0]).toContain('ArtChecking ·');
    expect(text(page, 'upcoming-row')[1]).toContain('Zoo');
    expect(text(page, 'upcoming-row')[2]).toMatch(/^PausedGym/);
    expect(text(page, 'upcoming-row')[3]).toMatch(/^EndedOld/);
  });

  it('says how to schedule an operation when nothing is scheduled', async () => {
    serve({});
    const page = await mountPage();
    expect(page.find('[data-testid="upcoming-empty"]').exists()).toBe(true);
    expect(page.find('.upcoming-group').exists()).toBe(false);
  });

  it('says when the scheduled operations could not be read', async () => {
    serve({}, true);
    const page = await mountPage();
    expect(page.find('[data-testid="upcoming-error"]').exists()).toBe(true);
  });
});
