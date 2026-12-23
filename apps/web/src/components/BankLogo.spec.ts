import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import BankLogo from './BankLogo.vue';

describe('BankLogo', () => {
  it('shows the logo as a decorative image', () => {
    const wrapper = mount(BankLogo, {
      props: { bank: { name: 'CIC', logo: 'data:image/png;base64,AA' } },
    });
    expect(wrapper.find('img').attributes('src')).toBe('data:image/png;base64,AA');
    expect(wrapper.find('img').attributes('alt')).toBe('');
    expect(wrapper.attributes('aria-hidden')).toBe('true');
  });

  it('falls back to the initials without a logo', () => {
    const wrapper = mount(BankLogo, { props: { bank: { name: 'Trade Republic', logo: null } } });
    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.attributes('data-initials')).toBe('TR');
    expect(wrapper.text()).toBe('');
  });

  it('sizes the box from the size prop', () => {
    const wrapper = mount(BankLogo, { props: { bank: { name: 'CIC' }, size: 32 } });
    expect(wrapper.attributes('style')).toContain('--bank-logo-size: 32px');
  });
});
