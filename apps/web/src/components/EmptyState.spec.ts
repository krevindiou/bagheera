import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import EmptyState from './EmptyState.vue';

describe('EmptyState', () => {
  it('shows a title, a line of text and its one action', () => {
    const wrapper = mount(EmptyState, {
      props: { title: 'No accounts yet', text: 'Add one to follow its balance.' },
      slots: { default: '<a href="#">Add an account</a>' },
      attrs: { 'data-testid': 'empty' },
    });
    expect(wrapper.attributes('data-testid')).toBe('empty');
    expect(wrapper.get('h2').text()).toBe('No accounts yet');
    expect(wrapper.text()).toContain('Add one to follow its balance.');
    expect(wrapper.findAll('a').map((a) => a.text())).toEqual(['Add an account']);
  });

  it('leaves the text out when there is none', () => {
    const wrapper = mount(EmptyState, { props: { title: 'Nothing here' } });
    expect(wrapper.find('p').exists()).toBe(false);
  });
});
