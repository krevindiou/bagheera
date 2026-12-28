import { afterEach, describe, expect, it, vi } from 'vitest';
import { AMOUNT_CEILING } from '@bagheera/money';
import { mount } from '@vue/test-utils';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { setLocale } from '../../i18n';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../../api/client';
import SearchPanel from './search.vue';
import type { Category, PaymentMethod, SearchCriteria } from '../../domain/referenceData';

const apiClient = asMockedApiClient(realApiClient);

const categories: Category[] = [
  { id: 'c1', parentId: null, type: 'debit', name: 'Food' },
  { id: 'c2', parentId: null, type: 'credit', name: 'Salary' },
];
const paymentMethods: PaymentMethod[] = [
  { id: 'p1', name: 'Cash', type: 'debit' },
  { id: 'p2', name: 'Deposit', type: 'credit' },
];

function mountPanel(initialCriteria?: SearchCriteria, tags: string[] = []) {
  return mount(SearchPanel, {
    ...withGlobalPlugins(),
    props: { categories, paymentMethods, currency: 'EUR', tags, initialCriteria },
  });
}

describe('SearchPanel', () => {
  afterEach(async () => {
    vi.useRealTimers();
    await setLocale('en');
  });

  it('opens as a centred dialog', () => {
    expect(mountPanel().find('.dialog-panel[role="dialog"]').exists()).toBe(true);
  });

  it('suggests known third parties', async () => {
    vi.useFakeTimers();
    apiClient.GET.mockResolvedValue({
      data: [{ thirdParty: 'Landlord', categoryId: null }],
      error: undefined,
      response: new Response(),
    });
    const wrapper = mountPanel();
    const input = wrapper.find('#search-third-party');
    await input.setValue('Land');
    await vi.advanceTimersByTimeAsync(300);

    expect(apiClient.GET).toHaveBeenLastCalledWith('/operations/autocomplete', {
      params: { query: { q: 'Land', type: undefined } },
    });
    const list = wrapper.find(`datalist#${input.attributes('list')}`);
    expect(list.findAll('option').map((o) => o.attributes('value'))).toEqual(['Landlord']);
  });

  it("doesn't look up the remembered third party it opens with", async () => {
    vi.useFakeTimers();
    apiClient.GET.mockClear();
    mountPanel({ thirdParty: 'Landlord' });
    await vi.advanceTimersByTimeAsync(300);

    expect(apiClient.GET).not.toHaveBeenCalledWith('/operations/autocomplete', expect.anything());
  });

  it('says that a parent category includes its subcategories', () => {
    expect(mountPanel().find('#search-categories-hint').text()).toBe(
      'A parent category includes its subcategories.',
    );
  });

  it('defaults to "Any" type (no filter) with every other field empty', () => {
    const wrapper = mountPanel();
    expect((wrapper.find('#search-type-any').element as HTMLInputElement).checked).toBe(true);
    expect((wrapper.find('#search-reconciled').element as HTMLSelectElement).value).toBe('');
  });

  it('matches both types by default — no type is sent when "Any" is picked', async () => {
    const wrapper = mountPanel();
    await wrapper.find('form').trigger('submit');

    const [criteria] = wrapper.emitted('submit')![0] as [SearchCriteria];
    expect(criteria.type).toBeUndefined();
  });

  it('hydrates "Any" when the remembered criteria have no type', () => {
    const wrapper = mountPanel({ thirdParty: 'Foo' });
    expect((wrapper.find('#search-type-any').element as HTMLInputElement).checked).toBe(true);
  });

  it('offers categories/payment methods of both types when "Any" is picked', () => {
    const wrapper = mountPanel();
    const options = wrapper
      .findAll('#search-payment-methods input[type="checkbox"]')
      .map((o) => (o.element as HTMLInputElement).value);
    expect(options).toEqual(['p1', 'p2']);
  });

  it('groups payment methods under their type when "Any" is picked', async () => {
    const wrapper = mountPanel();
    const headings = () =>
      wrapper.findAll('#search-payment-methods .checkbox-list-group-label').map((h) => h.text());
    expect(headings()).toEqual(['Expense', 'Income']);
    expect(
      wrapper
        .findAll('#search-payment-methods [role="group"]')
        .map((g) => g.attributes('aria-label')),
    ).toEqual(['Expense', 'Income']);

    await wrapper.find('#search-type-debit').setValue(true);
    expect(headings()).toEqual([]);
  });

  it('keeps a selection made under "Any" when switching to its matching type', async () => {
    const wrapper = mountPanel();
    await wrapper.find('#search-categories-c1').setValue(true);
    await wrapper.find('#search-type-debit').setValue(true);
    await wrapper.find('form').trigger('submit');

    const [criteria] = wrapper.emitted('submit')![0] as [SearchCriteria];
    expect(criteria.categoryIds).toEqual(['c1']);
  });

  it('drops a selection that no longer matches once switched away from "Any"', async () => {
    const wrapper = mountPanel();
    await wrapper.find('#search-categories-c2').setValue(true);
    await wrapper.find('#search-type-debit').setValue(true);
    await wrapper.find('form').trigger('submit');

    const [criteria] = wrapper.emitted('submit')![0] as [SearchCriteria];
    expect(criteria.categoryIds).toBeUndefined();
  });

  it('hydrates every field from the initial criteria', () => {
    const wrapper = mountPanel({
      type: 'credit',
      thirdParty: 'Foo',
      categoryIds: ['c2'],
      paymentMethodIds: ['p2'],
      amountComparators: [{ operator: 'lt', value: 50 }],
      dateFrom: '2026-01-01',
      dateTo: '2026-01-31',
      notes: 'bar',
      reconciled: false,
    });
    expect((wrapper.find('#search-type-credit').element as HTMLInputElement).checked).toBe(true);
    expect((wrapper.find('#search-third-party').element as HTMLInputElement).value).toBe('Foo');
    expect((wrapper.find('#search-amount-operator-1').element as HTMLSelectElement).value).toBe(
      'lt',
    );
    expect((wrapper.find('#search-date-from').element as HTMLInputElement).value).toBe(
      '2026-01-01',
    );
    expect((wrapper.find('#search-notes').element as HTMLInputElement).value).toBe('bar');
    expect((wrapper.find('#search-reconciled').element as HTMLSelectElement).value).toBe('false');
  });

  it('builds and emits criteria on submit, trimming text and dropping empty fields', async () => {
    const wrapper = mountPanel();
    await wrapper.find('#search-third-party').setValue('  Landlord  ');
    await wrapper.find('#search-categories-c1').setValue(true);
    await wrapper.find('#search-payment-methods-p1').setValue(true);
    await wrapper.find('#search-amount-operator-1').setValue('gt');
    await wrapper.findAll('input[inputmode="decimal"]')[0].setValue(100);
    await wrapper.find('#search-date-from').setValue('2026-01-01');
    await wrapper.find('#search-date-to').setValue('2026-01-31');
    await wrapper.find('#search-notes').setValue('  rent  ');
    await wrapper.find('#search-reconciled').setValue('true');
    await wrapper.find('form').trigger('submit');

    expect(wrapper.emitted('submit')).toEqual([
      [
        {
          thirdParty: 'Landlord',
          categoryIds: ['c1'],
          paymentMethodIds: ['p1'],
          amountComparators: [{ operator: 'gt', value: 100 }],
          dateFrom: '2026-01-01',
          dateTo: '2026-01-31',
          notes: 'rent',
          reconciled: true,
        },
      ],
    ]);
  });

  it('offers no tag filter while the member has no tags', () => {
    expect(mountPanel().find('#search-tags').exists()).toBe(false);
  });

  it('filters by the ticked tags, and hydrates them', async () => {
    const wrapper = mountPanel(undefined, ['Home', 'Summer 2026']);
    await wrapper.find('[id="search-tags-Summer%202026"]').setValue(true);
    await wrapper.find('form').trigger('submit');
    const [criteria] = wrapper.emitted('submit')![0] as [SearchCriteria];
    expect(criteria.tags).toEqual(['Summer 2026']);

    const hydrated = mountPanel({ tags: ['Home'] }, ['Home', 'Summer 2026']);
    expect((hydrated.find('#search-tags-Home').element as HTMLInputElement).checked).toBe(true);
  });

  it('lists a remembered tag once when a known one differs only by case, ticked', () => {
    const wrapper = mountPanel({ tags: ['Trip'] }, ['trip', 'Home']);
    const labels = wrapper.findAll('#search-tags label').map((label) => label.text());
    expect(labels).toEqual(['Trip', 'Home']);
    expect((wrapper.find('#search-tags-Trip').element as HTMLInputElement).checked).toBe(true);
  });

  it('keeps listing a remembered tag no operation bears any more, even once unticked', async () => {
    const wrapper = mountPanel({ tags: ['Gone'] }, ['Home']);
    expect((wrapper.find('#search-tags-Gone').element as HTMLInputElement).checked).toBe(true);

    await wrapper.find('#search-tags-Gone').setValue(false);
    expect(wrapper.find('#search-tags-Gone').exists()).toBe(true);
    await wrapper.find('form').trigger('submit');
    const [criteria] = wrapper.emitted('submit')![0] as [SearchCriteria];
    expect(criteria.tags).toBeUndefined();
  });

  it("groups categories with children under their parent's name", () => {
    const wrapper = mount(SearchPanel, {
      ...withGlobalPlugins(),
      props: {
        categories: [...categories, { id: 'c3', parentId: 'c1', type: 'debit', name: 'Groceries' }],
        paymentMethods,
        currency: 'EUR',
      },
    });
    expect(wrapper.find('.checkbox-list-group-label').text()).toBe('Food');
    expect(wrapper.find('#search-categories-c3').exists()).toBe(true);
  });

  it('ignores an operator without an amount', async () => {
    const wrapper = mountPanel();
    await wrapper.find('#search-amount-operator-2').setValue('lt');
    await wrapper.find('form').trigger('submit');

    const [criteria] = wrapper.emitted('submit')![0] as [SearchCriteria];
    expect(criteria.amountComparators).toBeUndefined();
  });

  it('drops the amount comparator when a typed value is cleared back out', async () => {
    const wrapper = mountPanel();
    await wrapper.find('#search-amount-operator-1').setValue('gt');
    const amountInput = wrapper.findAll('input[inputmode="decimal"]')[0];
    await amountInput.setValue(100);
    await amountInput.setValue('');
    await wrapper.find('form').trigger('submit');

    const [criteria] = wrapper.emitted('submit')![0] as [SearchCriteria];
    expect(criteria.amountComparators).toBeUndefined();
  });

  it.each([0, 1])('cleans a pasted amount in amount filter %i', async (index) => {
    const wrapper = mountPanel();
    const amountInput = wrapper.findAll('input[inputmode="decimal"]')[index];
    const event = new Event('paste', { cancelable: true, bubbles: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => '1 234,56 €' } });
    amountInput.element.dispatchEvent(event);
    await wrapper.vm.$nextTick();

    expect(event.defaultPrevented).toBe(true);
    expect((amountInput.element as HTMLInputElement).value).toBe('1234.56');
  });

  it('reads and shows amounts with the French decimal comma', async () => {
    await setLocale('fr');
    const wrapper = mountPanel({ amountComparators: [{ operator: 'gte', value: 7.5 }] });
    const [first, second] = wrapper.findAll('input[inputmode="decimal"]');
    expect((first.element as HTMLInputElement).value).toBe('7,5');

    await first.setValue('12,50');
    await second.setValue('20,125');
    await wrapper.find('form').trigger('submit');

    const [criteria] = wrapper.emitted('submit')![0] as [SearchCriteria];
    expect(criteria.amountComparators).toEqual([
      { operator: 'gte', value: 12.5 },
      { operator: 'eq', value: 20.125 },
    ]);
  });

  it("shows the account's currency symbol beside both amounts", () => {
    const symbols = mountPanel().findAll('.input-group-text');
    expect(symbols.map((s) => s.text())).toEqual(['€', '€']);
  });

  it.each([
    [0, '12,3,4x', 'The amount is not a valid number.'],
    [1, 'abc', 'The amount is not a valid number.'],
    [0, String(AMOUNT_CEILING + 1), 'Enter a smaller amount.'],
    [1, String(AMOUNT_CEILING + 1), 'Enter a smaller amount.'],
  ])('blocks submit while amount %i is "%s", until it is fixed', async (index, text, message) => {
    const wrapper = mountPanel();
    const input = wrapper.findAll('input[inputmode="decimal"]')[index];
    await input.setValue(text);
    await wrapper.find('form').trigger('submit');

    expect(wrapper.emitted('submit')).toBeUndefined();
    expect(input.classes()).toContain('is-invalid');
    expect(input.attributes('aria-invalid')).toBe('true');
    expect(wrapper.get(`#${input.attributes('aria-describedby')}`).text()).toBe(message);

    await input.setValue('12');
    expect(input.attributes('aria-invalid')).toBeUndefined();
    await wrapper.find('form').trigger('submit');
    expect(wrapper.emitted('submit')).toHaveLength(1);
  });

  it.each([0, -5, AMOUNT_CEILING])('accepts %s as a threshold, as the API does', async (value) => {
    const wrapper = mountPanel();
    await wrapper.findAll('input[inputmode="decimal"]')[0].setValue(String(value));
    await wrapper.find('form').trigger('submit');

    const [criteria] = wrapper.emitted('submit')![0] as [SearchCriteria];
    expect(criteria.amountComparators).toEqual([{ operator: 'eq', value }]);
  });

  it('defaults the operator to "=" when a value is typed while it is still "Any"', async () => {
    const wrapper = mountPanel();
    await wrapper.findAll('input[inputmode="decimal"]')[0].setValue(1000);
    await wrapper.find('form').trigger('submit');

    const [criteria] = wrapper.emitted('submit')![0] as [SearchCriteria];
    expect(criteria.amountComparators).toEqual([{ operator: 'eq', value: 1000 }]);
  });

  it('does not override an operator the member already chose', async () => {
    const wrapper = mountPanel();
    await wrapper.find('#search-amount-operator-1').setValue('lt');
    await wrapper.findAll('input[inputmode="decimal"]')[0].setValue(1000);
    await wrapper.find('form').trigger('submit');

    const [criteria] = wrapper.emitted('submit')![0] as [SearchCriteria];
    expect(criteria.amountComparators).toEqual([{ operator: 'lt', value: 1000 }]);
  });

  it('submits the second amount row when the first is empty, and again once reopened', async () => {
    const wrapper = mountPanel();
    await wrapper.findAll('input[inputmode="decimal"]')[1].setValue(20);
    await wrapper.find('form').trigger('submit');

    const [criteria] = wrapper.emitted('submit')![0] as [SearchCriteria];
    expect(criteria.amountComparators).toEqual([{ operator: 'eq', value: 20 }]);

    const reopened = mountPanel(criteria);
    await reopened.find('form').trigger('submit');
    expect(reopened.emitted('submit')![0]).toEqual([criteria]);
  });

  it('includes the second amount row once the first is set too', async () => {
    const wrapper = mountPanel();
    await wrapper.find('#search-amount-operator-1').setValue('gte');
    await wrapper.findAll('input[inputmode="decimal"]')[0].setValue(10);
    await wrapper.find('#search-amount-operator-2').setValue('lte');
    await wrapper.findAll('input[inputmode="decimal"]')[1].setValue(20);
    await wrapper.find('form').trigger('submit');

    const [criteria] = wrapper.emitted('submit')![0] as [SearchCriteria];
    expect(criteria.amountComparators).toEqual([
      { operator: 'gte', value: 10 },
      { operator: 'lte', value: 20 },
    ]);
  });

  it('drops a category/payment-method selection that no longer matches the type', async () => {
    const wrapper = mountPanel({ type: 'debit', categoryIds: ['c1'], paymentMethodIds: ['p1'] });
    await wrapper.find('#search-type-credit').setValue(true);
    await wrapper.find('form').trigger('submit');

    const [criteria] = wrapper.emitted('submit')![0] as [SearchCriteria];
    expect(criteria.categoryIds).toBeUndefined();
    expect(criteria.paymentMethodIds).toBeUndefined();

    // And switching back to debit restores the debit-only choices.
    await wrapper.find('#search-type-debit').setValue(true);
    await wrapper.find('#search-categories-c1').setValue(true);
    await wrapper.find('form').trigger('submit');

    const [secondCriteria] = wrapper.emitted('submit')![1] as [SearchCriteria];
    expect(secondCriteria.type).toBe('debit');
    expect(secondCriteria.categoryIds).toEqual(['c1']);
  });

  it('resets every field and emits clear when Clear is clicked', async () => {
    const wrapper = mountPanel({ type: 'credit', thirdParty: 'Foo', notes: 'bar' });
    const amountInput = wrapper.findAll('input[inputmode="decimal"]')[0];
    await amountInput.setValue('abc');
    await wrapper.find('[data-testid="search-clear"]').trigger('click');

    expect((wrapper.find('#search-type-any').element as HTMLInputElement).checked).toBe(true);
    expect((wrapper.find('#search-third-party').element as HTMLInputElement).value).toBe('');
    expect((amountInput.element as HTMLInputElement).value).toBe('');
    expect(amountInput.classes()).not.toContain('is-invalid');
    expect(wrapper.emitted('clear')).toHaveLength(1);
  });

  it('blocks submit and shows an error when "To" is before "From"', async () => {
    const wrapper = mountPanel();
    await wrapper.find('#search-date-from').setValue('2026-12-01');
    await wrapper.find('#search-date-to').setValue('2026-01-01');
    await wrapper.find('form').trigger('submit');

    expect(wrapper.emitted('submit')).toBeUndefined();
    const dateToInput = wrapper.find('#search-date-to').element as HTMLInputElement;
    expect(wrapper.text()).toContain('End date must be on or after the start date.');
    expect(dateToInput.getAttribute('aria-invalid')).toBe('true');
  });

  it('clears the date-range error once the dates are fixed', async () => {
    const wrapper = mountPanel();
    await wrapper.find('#search-date-from').setValue('2026-12-01');
    await wrapper.find('#search-date-to').setValue('2026-01-01');
    await wrapper.find('form').trigger('submit');
    expect(wrapper.emitted('submit')).toBeUndefined();

    await wrapper.find('#search-date-to').setValue('2026-12-31');
    expect(wrapper.text()).not.toContain('End date must be on or after the start date.');

    await wrapper.find('form').trigger('submit');
    expect(wrapper.emitted('submit')).toHaveLength(1);
  });

  it('allows an equal "From"/"To" pair', async () => {
    const wrapper = mountPanel();
    await wrapper.find('#search-date-from').setValue('2026-01-01');
    await wrapper.find('#search-date-to').setValue('2026-01-01');
    await wrapper.find('form').trigger('submit');

    expect(wrapper.emitted('submit')).toHaveLength(1);
  });

  it('gives the four amount controls distinct accessible names', () => {
    const wrapper = mountPanel();
    // First input has aria-label "Amount value"
    const firstInput = wrapper.findAll('input[inputmode="decimal"]')[0].element as HTMLInputElement;
    expect(firstInput.getAttribute('aria-label')).toBe('Amount value');
    // Second select has a visible label, "And amount"
    expect(wrapper.get('label[for="search-amount-operator-2"]').text()).toBe('And amount');
    // Second input has aria-label "Second amount value"
    const secondInput = wrapper.findAll('input[inputmode="decimal"]')[1]
      .element as HTMLInputElement;
    expect(secondInput.getAttribute('aria-label')).toBe('Second amount value');
  });
});
