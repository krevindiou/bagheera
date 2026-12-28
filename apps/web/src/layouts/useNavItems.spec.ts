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
  'import',
  'schedulers',
  'upcoming',
  'reports',
  'reports-new',
  'reports-edit',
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
  it('lists Home, Operations, Upcoming and Reports in that order', async () => {
    expect((await itemsOn('home')).map((i) => i.label)).toEqual([
      'Home',
      'Operations',
      'Upcoming',
      'Reports',
    ]);
  });

  it("lights Operations on an account's operations and import", async () => {
    for (const name of ['operations-home', 'operations', 'import']) {
      expect(activeKeys(await itemsOn(name))).toEqual(['operations']);
    }
  });

  it("lights Upcoming on its page and on an account's schedulers", async () => {
    for (const name of ['upcoming', 'schedulers']) {
      expect(activeKeys(await itemsOn(name))).toEqual(['upcoming']);
    }
  });

  it('lights Home on its own page', async () => {
    expect(activeKeys(await itemsOn('home'))).toEqual(['home']);
  });

  it('lights Reports on the reports list, new report and report edit pages', async () => {
    for (const name of ['reports', 'reports-new', 'reports-edit']) {
      expect(activeKeys(await itemsOn(name))).toEqual(['reports']);
    }
  });

  it('lights nothing on a settings page or Accounts, both in the avatar menu', async () => {
    expect(activeKeys(await itemsOn('settings-profile'))).toEqual([]);
    expect(activeKeys(await itemsOn('accounts'))).toEqual([]);
  });
});
