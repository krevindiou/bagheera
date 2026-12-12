import { afterEach, describe, expect, it } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { FIELD_LIMITS } from '@bagheera/reference-data';
import { withGlobalPlugins } from '../test-support/withGlobalPlugins';
import TagsInput from './TagsInput.vue';

let mounted: VueWrapper | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

function mountInput(modelValue: string[] = [], suggestions: string[] = []) {
  const wrapper: VueWrapper = mount(TagsInput, {
    ...withGlobalPlugins(),
    attachTo: document.body,
    props: {
      id: 'tags',
      suggestions,
      modelValue,
      'onUpdate:modelValue': (value: string[]) => wrapper.setProps({ modelValue: value }),
    },
  });
  mounted = wrapper;
  return wrapper;
}

async function type(wrapper: VueWrapper, text: string, key = 'Enter') {
  await wrapper.find('#tags').setValue(text);
  await wrapper.find('#tags').trigger('keydown', { key });
}

function chips(wrapper: VueWrapper) {
  return wrapper.findAll('[data-testid="tag-chip"]').map((chip) => chip.text());
}

describe('TagsInput', () => {
  it('adds the trimmed tag on Enter or a comma, and empties the field', async () => {
    const wrapper = mountInput();
    await type(wrapper, '  Summer 2026 ');
    await type(wrapper, 'Work', ',');

    expect(chips(wrapper)).toEqual(['Summer 2026', 'Work']);
    expect((wrapper.find('#tags').element as HTMLInputElement).value).toBe('');
  });

  it('adds the typed tag when the field is left', async () => {
    const wrapper = mountInput();
    await wrapper.find('#tags').setValue('Work');
    await wrapper.find('#tags').trigger('blur');

    expect(chips(wrapper)).toEqual(['Work']);
  });

  it('spells a tag as the known one matching it but for case', async () => {
    const wrapper = mountInput([], ['Summer 2026']);
    await type(wrapper, 'summer 2026');

    expect(chips(wrapper)).toEqual(['Summer 2026']);
  });

  it('ignores a tag already there, case-insensitively', async () => {
    const wrapper = mountInput(['Work']);
    await type(wrapper, 'WORK');

    expect(chips(wrapper)).toEqual(['Work']);
  });

  it('suggests only the known tags not picked yet', () => {
    const wrapper = mountInput(['work'], ['Work', 'Home']);
    const options = wrapper.findAll('datalist option').map((option) => option.attributes('value'));

    expect(options).toEqual(['Home']);
  });

  it('removes a tag through its button, moving focus to the field', async () => {
    const wrapper = mountInput(['Home', 'Work']);
    await wrapper.find('button[aria-label="Remove the tag Home"]').trigger('click');
    await flushPromises();

    expect(chips(wrapper)).toEqual(['Work']);
    expect(document.activeElement).toBe(wrapper.find('#tags').element);
  });

  it('makes the field read-only when the 10th tag is added, keeping it focusable', async () => {
    const nine = Array.from({ length: FIELD_LIMITS.TAGS_PER_OPERATION - 1 }, (_, i) => `tag ${i}`);
    const wrapper = mountInput(nine);
    await type(wrapper, 'last');

    expect(chips(wrapper)).toHaveLength(FIELD_LIMITS.TAGS_PER_OPERATION);
    expect(wrapper.find('#tags').attributes('readonly')).toBeDefined();
    expect(wrapper.find('#tags').attributes('disabled')).toBeUndefined();
  });

  it('makes the field writable again and focuses it when a tag is removed from a full set', async () => {
    const full = Array.from({ length: FIELD_LIMITS.TAGS_PER_OPERATION }, (_, i) => `tag ${i}`);
    const wrapper = mountInput(full);
    await wrapper.find('button[aria-label="Remove the tag tag 0"]').trigger('click');
    await flushPromises();

    expect(wrapper.find('#tags').attributes('readonly')).toBeUndefined();
    expect(document.activeElement).toBe(wrapper.find('#tags').element);
  });

  it('leaves Enter to the form while the field is empty', () => {
    const wrapper = mountInput();
    const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    wrapper.find('#tags').element.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
  });

  it('adds nothing more once an operation carries the most tags it can', async () => {
    const full = Array.from({ length: FIELD_LIMITS.TAGS_PER_OPERATION }, (_, i) => `tag ${i}`);
    const wrapper = mountInput(full);
    await type(wrapper, 'one more');

    expect(chips(wrapper)).toEqual(full);
  });
});
