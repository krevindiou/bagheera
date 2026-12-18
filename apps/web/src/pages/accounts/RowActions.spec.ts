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
    expect(trigger.attributes('aria-haspopup')).toBe('menu');
    expect(trigger.attributes('aria-expanded')).toBe('false');
    expect(wrapper.find('[role="menu"]').exists()).toBe(false);

    await trigger.trigger('click');
    expect(trigger.attributes('aria-expanded')).toBe('true');
    const items = wrapper.findAll('[role="menuitem"]');
    expect(items.map((i) => i.text())).toEqual(['Edit', 'Delete']);
    expect(items[1].classes()).toContain('row-action-danger');
  });

  it('hands over the chosen action and closes', async () => {
    const wrapper = mount(RowActions, {
      ...withGlobalPlugins(),
      props: { label: 'Chase', actions },
    });
    await wrapper.get('button').trigger('click');
    await wrapper.findAll('[role="menuitem"]')[1].trigger('click');
    expect(wrapper.emitted('select')).toEqual([['delete']]);
    expect(wrapper.find('[role="menu"]').exists()).toBe(false);
  });
});
