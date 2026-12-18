import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import SettingsSection from './SettingsSection.vue';

describe('SettingsSection', () => {
  it('names the section after its heading, with its description, body and one action', () => {
    const wrapper = mount(SettingsSection, {
      props: { title: 'Time zone', description: 'Sets your today.' },
      slots: { default: '<p class="body">Body</p>', actions: '<button>Save</button>' },
    });
    const section = wrapper.get('section');
    const heading = section.get('h2');
    expect(heading.text()).toBe('Time zone');
    expect(section.attributes('aria-labelledby')).toBe(heading.attributes('id'));
    expect(section.get('.settings-section-description').text()).toBe('Sets your today.');
    expect(section.find('.body').exists()).toBe(true);
    expect(section.get('.settings-section-actions').text()).toBe('Save');
  });

  it('leaves out an empty description and footer', () => {
    const wrapper = mount(SettingsSection, { props: { title: 'Passkeys' } });
    expect(wrapper.find('.settings-section-description').exists()).toBe(false);
    expect(wrapper.find('.settings-section-actions').exists()).toBe(false);
  });
});
