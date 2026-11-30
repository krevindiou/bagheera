import { defineComponent, h, ref } from 'vue';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import { useDismissable } from './useDismissable';

// Listeners live on `document`/`window`, so a host left mounted by one test
// would keep reacting in the next — torn down after each test instead.
const mounted = new Set<VueWrapper>();

function mountHost(initiallyOpen = true) {
  const open = ref(initiallyOpen);
  const Host = defineComponent({
    setup() {
      const root = ref<HTMLElement | null>(null);
      useDismissable(open, root);
      return () =>
        h('div', [
          h('div', { ref: root, id: 'inside' }, [
            h('button', { id: 'trigger' }, 'trigger'),
            h('button', { id: 'inner' }, 'inner'),
          ]),
          h('button', { id: 'outside' }, 'outside'),
        ]);
    },
  });
  const wrapper = mount(Host, { attachTo: document.body });
  mounted.add(wrapper);
  return { wrapper, open };
}

describe('useDismissable', () => {
  afterEach(() => {
    mounted.forEach((wrapper) => wrapper.unmount());
    mounted.clear();
  });

  it('closes on Escape', () => {
    const { open } = mountHost();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(open.value).toBe(false);
  });

  it('closes on a click outside the root', () => {
    const { wrapper, open } = mountHost();

    wrapper.get('#outside').element.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(open.value).toBe(false);
  });

  it('stays open on a click inside the root', () => {
    const { wrapper, open } = mountHost();

    wrapper.get('#inner').element.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(open.value).toBe(true);
  });

  it('closes on an outside click whose propagation is stopped', () => {
    const { wrapper, open } = mountHost();
    const outside = wrapper.get('#outside').element;
    outside.addEventListener('click', (event) => event.stopPropagation());

    outside.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(open.value).toBe(false);
  });

  it('hands focus back to the trigger when Escape closes it from inside', () => {
    const { open } = mountHost();
    document.getElementById('inner')!.focus();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(open.value).toBe(false);
    expect(document.activeElement?.id).toBe('trigger');
  });

  it('leaves focus alone when Escape closes it from outside', () => {
    const { open } = mountHost();
    document.getElementById('outside')!.focus();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(open.value).toBe(false);
    expect(document.activeElement?.id).toBe('outside');
  });

  it('closes when focus moves outside the root', () => {
    const { open } = mountHost();
    document.getElementById('inner')!.focus();

    document.getElementById('outside')!.focus();

    expect(open.value).toBe(false);
  });

  it('stays open while focus moves within the root or to nowhere', () => {
    const { open } = mountHost();
    document.getElementById('trigger')!.focus();

    document.getElementById('inner')!.focus();
    document.getElementById('inner')!.blur();

    expect(open.value).toBe(true);
  });

  // WebKit focuses the nearest focusable ancestor when a button is clicked.
  it('stays open when focus moves to an ancestor of the root', () => {
    const { wrapper, open } = mountHost();
    const ancestor = wrapper.element as HTMLElement;
    ancestor.tabIndex = -1;
    document.getElementById('trigger')!.focus();

    ancestor.focus();

    expect(open.value).toBe(true);
  });

  it('leaves a closed popover closed', () => {
    const { wrapper, open } = mountHost(false);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    wrapper.get('#outside').element.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(open.value).toBe(false);
  });

  it('stops listening once unmounted', () => {
    const { wrapper, open } = mountHost();
    wrapper.unmount();
    mounted.delete(wrapper);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(open.value).toBe(true);
  });
});
