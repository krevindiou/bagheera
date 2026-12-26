import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';
import { chosenCategory, pickCategory } from '../../test-support/categoryCombobox';
import { useSessionStore } from '../../stores/session.store';
import type { Category, SearchCriteria } from '../../domain/referenceData';
import OperationFilterBar from './OperationFilterBar.vue';

const categories: Category[] = [
  { id: 'c1', parentId: null, type: 'debit', name: 'Food' },
  { id: 'c2', parentId: null, type: 'credit', name: 'Salary' },
];

function mountBar(criteria?: SearchCriteria, disabled = false) {
  const wrapper = mount(OperationFilterBar, {
    ...withGlobalPlugins(),
    props: { criteria, categories, paymentMethods: [], disabled },
  });
  useSessionStore().setMember({
    email: 'm@example.com',
    country: 'FR',
    locale: 'en',
    timeZone: 'UTC',
  });
  return wrapper;
}

describe('OperationFilterBar', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date('2026-03-31T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('applies a period, a category and the reconciled state, merged with the rest', async () => {
    const wrapper = mountBar({ notes: 'keys' });
    await wrapper.get('#filter-period').setValue('lastMonth');
    expect(wrapper.emitted('apply')![0]).toEqual([
      { notes: 'keys', dateFrom: '2026-02-01', dateTo: '2026-02-28' },
    ]);

    await wrapper.setProps({ criteria: wrapper.emitted('apply')![0]![0] as SearchCriteria });
    await pickCategory(wrapper, '#filter-category', 'c1');
    await wrapper.get('#filter-reconciled').setValue('false');
    expect(wrapper.emitted('apply')![2]).toEqual([
      { notes: 'keys', dateFrom: '2026-02-01', dateTo: '2026-02-28', reconciled: false },
    ]);
    expect(wrapper.emitted('apply')![1]).toEqual([
      { notes: 'keys', dateFrom: '2026-02-01', dateTo: '2026-02-28', categoryIds: ['c1'] },
    ]);
  });

  it('shows the applied criteria in its fields', () => {
    const wrapper = mountBar({
      thirdParty: 'rent',
      dateFrom: '2026-03-01',
      dateTo: '2026-03-31',
      categoryIds: ['c2'],
      reconciled: true,
    });
    expect((wrapper.get('#filter-text').element as HTMLInputElement).value).toBe('rent');
    expect((wrapper.get('#filter-period').element as HTMLSelectElement).value).toBe('thisMonth');
    expect(chosenCategory(wrapper, '#filter-category')).toBe('c2');
    expect((wrapper.get('#filter-reconciled').element as HTMLSelectElement).value).toBe('true');
  });

  it('searches the text after a pause or on Enter', async () => {
    const wrapper = mountBar();
    const input = wrapper.get('#filter-text');
    await input.setValue('ren');
    await input.setValue('rent');
    expect(wrapper.emitted('apply')).toBeUndefined();
    vi.advanceTimersByTime(400);
    expect(wrapper.emitted('apply')).toEqual([[{ thirdParty: 'rent' }]]);

    await input.setValue('rent car');
    await input.trigger('keydown', { key: 'Enter' });
    expect(wrapper.emitted('apply')![1]).toEqual([{ thirdParty: 'rent car' }]);
    vi.advanceTimersByTime(400);
    expect(wrapper.emitted('apply')).toHaveLength(2);
  });

  it('removes a chip, clearing when none is left, and clears them all', async () => {
    const wrapper = mountBar({ thirdParty: 'rent', reconciled: false });
    const chips = wrapper.findAll('[data-testid="filter-chip"]');
    expect(chips.map((c) => c.text())).toEqual(['“rent”', 'Not reconciled']);
    expect(chips[0].attributes('aria-label')).toBe('Remove filter “rent”');
    await chips[0].trigger('click');
    expect(wrapper.emitted('apply')).toEqual([[{ reconciled: false }]]);

    await wrapper.get('[data-testid="filters-clear"]').trigger('click');
    expect(wrapper.emitted('clear')).toHaveLength(1);

    await wrapper.setProps({ criteria: { reconciled: false } });
    expect(wrapper.find('[data-testid="filters-clear"]').exists()).toBe(false);
    await wrapper.get('[data-testid="filter-chip"]').trigger('click');
    expect(wrapper.emitted('clear')).toHaveLength(2);
  });

  it('resets each field to Any, clearing once nothing is left', async () => {
    const all: SearchCriteria = {
      thirdParty: 'rent',
      dateFrom: '2026-03-01',
      dateTo: '2026-03-31',
      categoryIds: ['c1'],
      reconciled: true,
    };
    const wrapper = mountBar(all);
    await wrapper.get('#filter-period').setValue('');
    await pickCategory(wrapper, '#filter-category', '');
    await wrapper.get('#filter-reconciled').setValue('');
    await wrapper.get('#filter-text').setValue('');
    await wrapper.get('#filter-text').trigger('keydown', { key: 'Enter' });
    const without = (...fields: (keyof SearchCriteria)[]) =>
      Object.fromEntries(
        Object.entries(all).filter(([k]) => !fields.includes(k as keyof SearchCriteria)),
      );
    expect(wrapper.emitted('apply')).toEqual([
      [without('dateFrom', 'dateTo')],
      [without('categoryIds')],
      [without('reconciled')],
      [without('thirdParty')],
    ]);

    await wrapper.setProps({ criteria: { reconciled: false } });
    await wrapper.get('#filter-reconciled').setValue('');
    expect(wrapper.emitted('clear')).toHaveLength(1);
  });

  it('shows dates from the full search as chosen dates, and leaves unchanged text alone', async () => {
    const wrapper = mountBar({ thirdParty: 'rent', dateFrom: '2026-02-03' });
    const period = wrapper.get('#filter-period');
    expect((period.element as HTMLSelectElement).value).toBe('custom');
    expect(period.find('option[value="custom"]').text()).toBe('Chosen dates');
    await wrapper.get('#filter-text').trigger('keydown', { key: 'Enter' });
    expect(wrapper.emitted('apply')).toBeUndefined();
  });

  it('takes no change while disabled, as while an account loads', () => {
    const wrapper = mountBar({ reconciled: false }, true);
    expect(wrapper.get('fieldset').attributes('disabled')).toBeDefined();
  });

  it('opens the full search from "More filters"', async () => {
    const wrapper = mountBar();
    await wrapper.get('[data-testid="more-filters"]').trigger('click');
    expect(wrapper.emitted('more')).toHaveLength(1);
  });
});
