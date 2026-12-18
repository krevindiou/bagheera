import { describe, expect, it } from 'vitest';
import { enableAutoUnmount, mount } from '@vue/test-utils';
import { afterEach } from 'vitest';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';
import RowActions from './RowActions.vue';

enableAutoUnmount(afterEach);

const actions = [
  { key: 'edit', label: 'Edit' },
  { key: 'delete', label: 'Delete', danger: true },
];

describe('RowActions', () => {
  it('names its menu button after the object it acts on', async () => {
    const wrapper = mount(RowActions, {
      ...withGlobalPlugins(),
      props: { label: 'Chase', actions },
    });
    const trigger = wrapper.get('button');
    expect(trigger.attributes('aria-label')).toBe('Actions for Chase');
    // A disclosure, like the app's other popovers: no menu role without
    // the arrow-key model it promises.
    expect(trigger.attributes('aria-haspopup')).toBeUndefined();
    expect(trigger.attributes('aria-expanded')).toBe('false');
    expect(wrapper.find('.row-action').exists()).toBe(false);

    await trigger.trigger('click');
    expect(trigger.attributes('aria-expanded')).toBe('true');
    expect(wrapper.find('[role="menu"], [role="menuitem"]').exists()).toBe(false);
    const items = wrapper.findAll('button.row-action');
    expect(items.map((i) => i.text())).toEqual(['Edit', 'Delete']);
    expect(items[1].classes()).toContain('row-action-danger');
  });

  it('hands over the chosen action, closes, and gives focus back to its button', async () => {
    const wrapper = mount(RowActions, {
      ...withGlobalPlugins(),
      props: { label: 'Chase', actions },
      attachTo: document.body,
    });
    const trigger = wrapper.get('button');
    await trigger.trigger('click');
    const item = wrapper.findAll('button.row-action')[1];
    (item.element as HTMLButtonElement).focus();
    await item.trigger('click');
    expect(wrapper.emitted('select')).toEqual([['delete']]);
    expect(wrapper.find('.row-action').exists()).toBe(false);
    // Whatever opens next (a confirm, a dialog) hands focus back here.
    expect(document.activeElement).toBe(trigger.element);
  });
});
