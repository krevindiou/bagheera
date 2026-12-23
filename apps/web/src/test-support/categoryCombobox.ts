import type { DOMWrapper, VueWrapper } from '@vue/test-utils';

// CategorySelect's combobox, as a page spec drives it: the field found by
// `selector`, its listbox found through the field's aria-controls. The
// options stay in the DOM (only hidden) while the list is closed.
type Root = VueWrapper | DOMWrapper<Element>;

function listbox(wrapper: Root, selector: string): DOMWrapper<Element> {
  return wrapper.get(`[id="${wrapper.get(selector).attributes('aria-controls')}"]`);
}

// The chosen category's id, '' for none: what a <select>'s value gave.
export function chosenCategory(wrapper: Root, selector: string): string {
  return listbox(wrapper, selector).find('[aria-selected="true"]').attributes('data-value') ?? '';
}

export function categoryOptionTexts(wrapper: Root, selector: string): string[] {
  return listbox(wrapper, selector)
    .findAll('[role="option"]')
    .map((option) => option.text());
}

// Opens the list and clicks the option of `id` ('' for the empty option).
export async function pickCategory(wrapper: Root, selector: string, id: string) {
  await wrapper.get(selector).trigger('focus');
  await listbox(wrapper, selector).get(`[data-value="${id}"]`).trigger('click');
}
