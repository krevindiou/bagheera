import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { withGlobalPlugins } from '../test-support/withGlobalPlugins';
import AuthLayout from './AuthLayout.vue';

function mountLayout() {
  const { global } = withGlobalPlugins();
  return mount(AuthLayout, {
    slots: { default: '<h2>Sign in</h2>' },
    // Its own spec covers it; here it would need the API client.
    global: { ...global, stubs: { LanguageSwitcher: true } },
  });
}

describe('AuthLayout', () => {
  it('names the product in the h1 and says what it does', () => {
    const wrapper = mountLayout();
    expect(wrapper.get('h1').text()).toBe('Bagheera');
    expect(wrapper.get('.public-lead').text()).toBe(
      'A personal finance manager: your banks, accounts and operations, kept by hand.',
    );
  });

  it('lists three concrete benefits, the passkey explained in one sentence', () => {
    const benefits = mountLayout().findAll('.public-benefits li');
    expect(benefits.map((benefit) => benefit.get('h3').text())).toEqual([
      'Every operation by hand',
      'Your bank statements, imported',
      'No password',
    ]);
    expect(benefits[2].get('p').text()).toBe(
      'You sign in with a passkey: your fingerprint, face or device PIN unlocks it.',
    );
  });

  it('renders the page inside the card', () => {
    expect(mountLayout().get('.auth-card h2').text()).toBe('Sign in');
  });

  it('shows a preview of the app, hidden from assistive technology', () => {
    const preview = mountLayout().get('.public-preview');
    expect(preview.attributes('aria-hidden')).toBe('true');
    expect(preview.findAll('.public-preview-row')).toHaveLength(3);
    expect(preview.text()).toContain('−');
  });
});
