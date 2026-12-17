import { describe, expect, it } from 'vitest';
import { defineComponent, h } from 'vue';
import { mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { withGlobalPlugins } from '../test-support/withGlobalPlugins';
import { useNavItems, type NavItem } from './useNavItems';

const ROUTE_NAMES = [
  'home',
  'accounts',
  'operations-home',
  'operations',
  'operations-import',
  'schedulers',
  'reports',
  'settings-profile',
];

async function itemsOn(name: string): Promise<NavItem[]> {
  const stub = { template: '<div />' };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ROUTE_NAMES.map((routeName) => ({
      path: `/${routeName}/:accountId?`,
      name: routeName,
      component: stub,
    })),
  });
  await router.push({ name, params: { accountId: 'a1' } });
  let items!: ReturnType<typeof useNavItems>;
  mount(
    defineComponent({
      setup() {
        items = useNavItems();
        return () => h('div');
      },
    }),
    withGlobalPlugins(router),
  );
  return items.value;
}

const activeKeys = (items: NavItem[]) => items.filter((i) => i.active).map((i) => i.key);

describe('useNavItems', () => {
  it('lists Home, Operations and Reports in that order', async () => {
    expect((await itemsOn('home')).map((i) => i.label)).toEqual(['Home', 'Operations', 'Reports']);
  });

  it("lights Operations on an account's operations, import and schedulers", async () => {
    for (const name of ['operations-home', 'operations', 'operations-import', 'schedulers']) {
      expect(activeKeys(await itemsOn(name))).toEqual(['operations']);
    }
  });

  it('lights Home and Reports on their own pages', async () => {
    expect(activeKeys(await itemsOn('home'))).toEqual(['home']);
    expect(activeKeys(await itemsOn('reports'))).toEqual(['reports']);
  });

  it('lights nothing on a settings page or Accounts, both in the avatar menu', async () => {
    expect(activeKeys(await itemsOn('settings-profile'))).toEqual([]);
    expect(activeKeys(await itemsOn('accounts'))).toEqual([]);
  });
});
