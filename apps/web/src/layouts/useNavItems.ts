import { computed, type ComputedRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, type RouteLocationRaw } from 'vue-router';
import type { IconName } from '../components/appIcons';

export interface NavItem {
  key: 'home' | 'accounts' | 'reports';
  label: string;
  to: RouteLocationRaw;
  icon: IconName;
  active: boolean;
}

// An account's operations, import and schedulers are reached through
// Accounts, so they light it up. Settings live in the avatar menu.
const ACCOUNT_ROUTES = ['accounts', 'operations', 'operations-import', 'schedulers'];

/** The destinations shared by the top bar and the phone tab bar. */
export function useNavItems(): ComputedRef<NavItem[]> {
  const route = useRoute();
  const { t } = useI18n();
  return computed(() => {
    const name = String(route.name);
    return [
      {
        key: 'home',
        label: t('nav.home'),
        to: { name: 'home' },
        icon: 'home',
        active: name === 'home',
      },
      {
        key: 'accounts',
        label: t('nav.accounts'),
        to: { name: 'accounts' },
        icon: 'card',
        active: ACCOUNT_ROUTES.includes(name),
      },
      {
        key: 'reports',
        label: t('nav.reports'),
        to: { name: 'reports' },
        icon: 'trendUp',
        active: name === 'reports',
      },
    ];
  });
}
