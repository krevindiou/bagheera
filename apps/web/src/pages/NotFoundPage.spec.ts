import { describe, expect, it } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { withGlobalPlugins } from '../test-support/withGlobalPlugins';
import NotFoundPage from './NotFoundPage.vue';

describe('NotFoundPage', () => {
  it('says the page is missing and links back home', async () => {
    const stub = { template: '<div />' };
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/en/home', name: 'home', component: stub },
        { path: '/en/:pathMatch(.*)*', component: NotFoundPage },
      ],
    });
    await router.push('/en/no/such/page');
    const wrapper = mount(NotFoundPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.get('[data-testid="not-found"]').text()).toContain('Page not found');
    expect(wrapper.get('a.btn-primary').attributes('href')).toBe('/en/home');
  });
});
