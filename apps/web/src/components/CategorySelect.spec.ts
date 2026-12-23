import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import { groupCategories, type Category } from '../domain/referenceData';
import { withGlobalPlugins } from '../test-support/withGlobalPlugins';
import CategorySelect from './CategorySelect.vue';

// Two standalone categories (Rent, Énergie) and a parent with a child
// (Food > Groceries) — groupCategories lists the standalone group first,
// so the display order is Rent, Énergie, Food, Food > Groceries.
const categories: Category[] = [
  { id: 'c1', parentId: null, type: 'debit', name: 'Food' },
  { id: 'c2', parentId: 'c1', type: 'debit', name: 'Groceries' },
  { id: 'c3', parentId: null, type: 'debit', name: 'Rent' },
  { id: 'c4', parentId: null, type: 'debit', name: 'Énergie' },
];
const groups = groupCategories(categories);

let mounted: VueWrapper | undefined;
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

function mountSelect(
  options: {
    props?: { emptyLabel?: string; modelValue?: string | string[]; multiple?: boolean };
    attrs?: Record<string, unknown>;
  } = {},
) {
  const wrapper: VueWrapper = mount(CategorySelect, {
    ...withGlobalPlugins(),
    attachTo: document.body,
    props: {
      groups,
      allCategories: categories,
      ...options.props,
      'onUpdate:modelValue': (value: string | string[]) => wrapper.setProps({ modelValue: value }),
    },
    attrs: options.attrs,
  });
  mounted = wrapper;
  return wrapper;
}

const field = (wrapper: VueWrapper) => wrapper.find<HTMLInputElement>('[role="combobox"]');
const optionTexts = (wrapper: VueWrapper) =>
  wrapper.findAll('[role="option"]').map((option) => option.text());
const activeText = (wrapper: VueWrapper) => {
  const id = field(wrapper).attributes('aria-activedescendant');
  return id ? document.getElementById(id)?.textContent?.trim() : undefined;
};

async function typeInto(wrapper: VueWrapper, text: string) {
  await field(wrapper).trigger('focus');
  await field(wrapper).setValue(text);
}

describe('CategorySelect (single)', () => {
  it('shows the chosen category, or the empty label, in a closed combobox', () => {
    const chosen = mountSelect({ props: { modelValue: 'c2' } });
    expect(field(chosen).element.value).toBe('Food > Groceries');
    expect(field(chosen).attributes('aria-expanded')).toBe('false');
    chosen.unmount();

    const none = mountSelect({ props: { emptyLabel: 'No category', modelValue: '' } });
    expect(field(none).element.value).toBe('No category');
  });

  it('opens on focus with every category, grouped under its parent, the empty option first', async () => {
    const wrapper = mountSelect({ props: { emptyLabel: 'No category', modelValue: 'c3' } });
    await field(wrapper).trigger('focus');

    expect(field(wrapper).attributes('aria-expanded')).toBe('true');
    expect(optionTexts(wrapper)).toEqual([
      'No category',
      'Rent',
      'Énergie',
      'Food',
      'Food > Groceries',
    ]);
    expect(wrapper.find('.category-group-label').text()).toBe('Food');
    expect(activeText(wrapper)).toBe('Rent');
  });

  it('filters on the full label, case and accents ignored, and keeps the empty option', async () => {
    const wrapper = mountSelect({ props: { emptyLabel: 'No category' } });

    await typeInto(wrapper, 'FOOD');
    expect(optionTexts(wrapper)).toEqual(['No category', 'Food', 'Food > Groceries']);

    await field(wrapper).setValue('energie');
    expect(optionTexts(wrapper)).toEqual(['No category', 'Énergie']);
    expect(wrapper.find('.category-group-label').exists()).toBe(false);

    await field(wrapper).setValue('zzz');
    expect(optionTexts(wrapper)).toEqual(['No category']);
    expect(wrapper.find('.category-no-match').text()).toBe('No matching category');
  });

  it('picks the first match on Enter, not the empty option', async () => {
    const wrapper = mountSelect({ props: { emptyLabel: 'No category', modelValue: '' } });

    await typeInto(wrapper, 'groc');
    await field(wrapper).trigger('keydown', { key: 'Enter' });

    expect(wrapper.emitted('update:modelValue')).toEqual([['c2']]);
    expect(field(wrapper).attributes('aria-expanded')).toBe('false');
    expect(field(wrapper).element.value).toBe('Food > Groceries');
  });

  it('walks the list with the arrow keys, within its ends', async () => {
    const wrapper = mountSelect({ props: { emptyLabel: 'No category', modelValue: '' } });
    await field(wrapper).trigger('focus');
    expect(activeText(wrapper)).toBe('No category');

    await field(wrapper).trigger('keydown', { key: 'ArrowUp' });
    expect(activeText(wrapper)).toBe('No category');
    await field(wrapper).trigger('keydown', { key: 'ArrowDown' });
    await field(wrapper).trigger('keydown', { key: 'ArrowDown' });
    expect(activeText(wrapper)).toBe('Énergie');
    await field(wrapper).trigger('keydown', { key: 'Enter' });

    expect(wrapper.emitted('update:modelValue')).toEqual([['c4']]);
  });

  it('picks the empty option with a click', async () => {
    const wrapper = mountSelect({ props: { emptyLabel: 'No category', modelValue: 'c3' } });
    await field(wrapper).trigger('focus');
    await wrapper.findAll('[role="option"]')[0]!.trigger('click');

    expect(wrapper.emitted('update:modelValue')).toEqual([['']]);
    expect(field(wrapper).element.value).toBe('No category');
  });

  it('puts the chosen label back, unchanged, on Escape or on leaving the field', async () => {
    const wrapper = mountSelect({ props: { modelValue: 'c3' } });

    await typeInto(wrapper, 'gro');
    await field(wrapper).trigger('keydown', { key: 'Escape' });
    expect(field(wrapper).element.value).toBe('Rent');
    expect(field(wrapper).attributes('aria-expanded')).toBe('false');

    await field(wrapper).setValue('');
    await field(wrapper).trigger('blur');
    expect(field(wrapper).element.value).toBe('Rent');
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
  });

  it('leaves Enter to the form while the list is closed', async () => {
    const wrapper = mountSelect({ props: { modelValue: 'c3' } });
    const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    field(wrapper).element.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
  });

  it('does not open while disabled', async () => {
    const wrapper = mountSelect({ attrs: { disabled: true } });
    await field(wrapper).trigger('click');

    expect(field(wrapper).attributes('aria-expanded')).toBe('false');
  });

  it('puts the id, class and listeners it is given on the field', async () => {
    const onBlur = vi.fn();
    const wrapper = mountSelect({ attrs: { id: 'category', class: 'form-select-sm', onBlur } });

    expect(field(wrapper).attributes('id')).toBe('category');
    expect(field(wrapper).classes()).toEqual(expect.arrayContaining(['form-select', 'form-select-sm']));
    expect(wrapper.find('[role="listbox"]').attributes('aria-labelledby')).toBe('category-label');
    await field(wrapper).trigger('blur');
    expect(onBlur).toHaveBeenCalledTimes(1);
  });
});

describe('CategorySelect (multiple)', () => {
  const values = (wrapper: VueWrapper) =>
    wrapper
      .findAll<HTMLInputElement>('input[type="checkbox"]')
      .map((input) => input.element.value);

  it('renders a checkbox list instead of a combobox', () => {
    const wrapper = mountSelect({ props: { multiple: true, modelValue: ['c1'] } });

    expect(wrapper.find('[role="combobox"]').exists()).toBe(false);
    expect(wrapper.find('[role="group"]').exists()).toBe(true);
    expect(values(wrapper)).toEqual(['c3', 'c4', 'c1', 'c2']);
  });

  it('binds an array of ids both ways, checking several without Ctrl/Cmd', async () => {
    const wrapper = mountSelect({ props: { multiple: true, modelValue: ['c1'] } });
    const checkboxes = wrapper.findAll<HTMLInputElement>('input[type="checkbox"]');
    const c1 = checkboxes.find((i) => i.element.value === 'c1')!;
    const c3 = checkboxes.find((i) => i.element.value === 'c3')!;

    expect(c1.element.checked).toBe(true);

    await c3.setValue(true);

    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([['c1', 'c3']]);
  });

  it('indents a child category under its group heading', () => {
    const wrapper = mountSelect({ props: { multiple: true } });

    expect(wrapper.find('.checkbox-list-group-label').text()).toBe('Food');
    const childLabel = wrapper
      .findAll('label')
      .find((label) => label.text() === 'Food > Groceries')!;
    expect(childLabel.element.closest('.form-check')!.className).toContain('form-check-child');
  });

  it('filters the list, keeping the categories it hides checked', async () => {
    const wrapper = mountSelect({ props: { multiple: true, modelValue: ['c3'] } });
    const filter = wrapper.find('input[type="search"]');

    await filter.setValue('GROC');
    expect(values(wrapper)).toEqual(['c2']);
    await wrapper.find<HTMLInputElement>('input[value="c2"]').setValue(true);
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([['c3', 'c2']]);

    await filter.setValue('zzz');
    expect(values(wrapper)).toEqual([]);
    expect(wrapper.text()).toContain('No matching category');

    await filter.setValue('');
    expect(wrapper.find<HTMLInputElement>('input[value="c3"]').element.checked).toBe(true);
  });

  it('derives the checkbox-list group id and aria-labelledby from the given id', () => {
    const wrapper = mountSelect({ props: { multiple: true }, attrs: { id: 'report-categories' } });
    const group = wrapper.find('[role="group"]');

    expect(group.attributes('id')).toBe('report-categories');
    expect(group.attributes('aria-labelledby')).toBe('report-categories-label');
    expect(wrapper.find('#report-categories-c3').exists()).toBe(true);
  });
});
