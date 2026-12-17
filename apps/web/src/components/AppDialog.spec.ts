import { afterEach, describe, expect, it } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { useConfirm } from '../composables/useConfirm';
import { withGlobalPlugins } from '../test-support/withGlobalPlugins';
import AppDialog from './AppDialog.vue';

// Escape and focus-trap listeners live on `window`: unmount after each test.
const mounted = new Set<VueWrapper>();

function mountDialog(props: { dirty?: boolean; subtitle?: string } = {}) {
  const wrapper = mount(AppDialog, {
    ...withGlobalPlugins(),
    props: { title: 'New operation', ...props },
    attrs: { novalidate: true },
    slots: {
      default: '<input id="field" />',
      actions: '<button type="submit" class="btn btn-primary">Save</button>',
    },
  });
  mounted.add(wrapper);
  return wrapper;
}

function pressEscape() {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
}

describe('AppDialog', () => {
  afterEach(() => {
    mounted.forEach((wrapper) => wrapper.unmount());
    mounted.clear();
    const { state, settle } = useConfirm();
    if (state.visible) settle(false);
  });

  it('is a labelled modal dialog', () => {
    const wrapper = mountDialog();
    const dialog = wrapper.get('[role="dialog"]');
    expect(dialog.attributes('aria-modal')).toBe('true');
    expect(dialog.attributes('aria-labelledby')).toBe(wrapper.get('h2').attributes('id'));
    expect(wrapper.get('h2').text()).toBe('New operation');
    expect(wrapper.get('form').attributes('novalidate')).toBeDefined();
  });

  it('describes the dialog by its subtitle, when given', () => {
    const wrapper = mountDialog({ subtitle: 'Checking' });
    const subtitle = wrapper.get('.dialog-header p');
    expect(subtitle.text()).toBe('Checking');
    expect(wrapper.get('[role="dialog"]').attributes('aria-describedby')).toBe(
      subtitle.attributes('id'),
    );
    expect(mountDialog().get('[role="dialog"]').attributes('aria-describedby')).toBeUndefined();
  });

  it('closes at once when nothing changed', async () => {
    const wrapper = mountDialog();
    pressEscape();
    await wrapper.get('.dialog-close').trigger('click');
    await wrapper.get('[data-testid="dialog-cancel"]').trigger('click');
    await wrapper.get('.dialog-backdrop').trigger('click');
    await flushPromises();
    expect(wrapper.emitted('close')).toHaveLength(4);
    // A click inside the panel is not a backdrop click.
    await wrapper.get('[role="dialog"]').trigger('click');
    expect(wrapper.emitted('close')).toHaveLength(4);
  });

  it('asks before discarding changes', async () => {
    const wrapper = mountDialog({ dirty: true });
    const { state, settle } = useConfirm();

    pressEscape();
    await flushPromises();
    expect(state.visible).toBe(true);
    expect(state.options?.confirmLabel).toBe('Discard');
    settle(false);
    await flushPromises();
    expect(wrapper.emitted('close')).toBeUndefined();

    await wrapper.get('[data-testid="dialog-cancel"]').trigger('click');
    settle(true);
    await flushPromises();
    expect(wrapper.emitted('close')).toHaveLength(1);
  });

  it('ignores Escape while a confirmation is open', async () => {
    const wrapper = mountDialog();
    const { confirm, settle } = useConfirm();
    void confirm({ body: 'Delete?' });
    pressEscape();
    await flushPromises();
    expect(wrapper.emitted('close')).toBeUndefined();
    settle(false);
  });

  it('emits submit with the event', async () => {
    const wrapper = mountDialog();
    await wrapper.get('form').trigger('submit');
    expect(wrapper.emitted('submit')?.[0][0]).toBeInstanceOf(Event);
  });
});
