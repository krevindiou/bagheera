import { afterEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { withGlobalPlugins } from '../test-support/withGlobalPlugins';
import { useSessionStore } from '../stores/session.store';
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

  it('links to the source repository, opened in a new tab', () => {
    const link = mountLayout().get('.public-source a');
    expect(link.text()).toBe('Open source on GitHub');
    expect(link.find('svg').exists()).toBe(true);
    expect(link.attributes('href')).toBe('https://github.com/krevindiou/bagheera');
    expect(link.attributes('target')).toBe('_blank');
    expect(link.attributes('rel')).toBe('noopener noreferrer');
  });

  describe("the operator's pages", () => {
    afterEach(() => {
      delete window.__RUNTIME_CONFIG__;
    });

    it('links to the privacy policy and legal notice when set', () => {
      window.__RUNTIME_CONFIG__ = {
        privacyUrl: 'https://example.org/privacy',
        legalUrl: 'https://example.org/legal',
      };
      const wrapper = mountLayout();
      expect(wrapper.get('[data-testid="privacy-link"]').attributes('href')).toBe(
        'https://example.org/privacy',
      );
      expect(wrapper.get('[data-testid="privacy-link"]').text()).toBe('Privacy');
      expect(wrapper.get('[data-testid="legal-link"]').attributes('href')).toBe(
        'https://example.org/legal',
      );
      expect(wrapper.get('[data-testid="legal-link"]').text()).toBe('Legal notice');
    });

    it('shows neither when unset', () => {
      const wrapper = mountLayout();
      expect(wrapper.find('[data-testid="privacy-link"]').exists()).toBe(false);
      expect(wrapper.find('[data-testid="legal-link"]').exists()).toBe(false);
    });
  });

  it('renders the page inside the card', () => {
    expect(mountLayout().get('.auth-card h2').text()).toBe('Sign in');
  });

  it('shows a preview of the app, hidden from assistive technology', () => {
    const preview = mountLayout().get('.public-preview');
    expect(preview.attributes('aria-hidden')).toBe('true');
    expect(preview.findAll('.public-preview-row')).toHaveLength(3);
    expect(preview.findAll('polyline')).toHaveLength(1);
    expect(preview.text()).toContain('−');
  });

  it('is a plain card inside the app for a signed-in member, with no second main', () => {
    const { global } = withGlobalPlugins();
    useSessionStore().setMember({
      email: 'member@example.com',
      country: 'FR',
      locale: 'en',
      timeZone: 'UTC',
    });
    const wrapper = mount(AuthLayout, {
      slots: { default: '<h2>Confirm your new email address</h2>' },
      global: { ...global, stubs: { LanguageSwitcher: true } },
    });
    expect(wrapper.find('main').exists()).toBe(false);
    expect(wrapper.find('h1').exists()).toBe(false);
    expect(wrapper.find('.public-source').exists()).toBe(false);
    expect(wrapper.get('.auth-card h2').text()).toBe('Confirm your new email address');
  });
});
