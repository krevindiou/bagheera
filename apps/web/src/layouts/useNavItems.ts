import { computed, type ComputedRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, type RouteLocationRaw } from 'vue-router';
import type { IconName } from '../components/appIcons';

export interface NavItem {
  key: 'home' | 'operations' | 'upcoming' | 'reports';
  label: string;
  to: RouteLocationRaw;
  icon: IconName;
  active: boolean;
}

// An account's operations and import light up Operations, its schedulers
// Upcoming, the report editor Reports. Accounts and Settings live in the avatar menu.
const OPERATION_ROUTES = ['operations-home', 'operations', 'import'];
const UPCOMING_ROUTES = ['upcoming', 'schedulers'];
const REPORT_ROUTES = ['reports', 'reports-new', 'reports-edit'];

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
        key: 'operations',
        label: t('nav.operations'),
        to: { name: 'operations-home' },
        icon: 'card',
        active: OPERATION_ROUTES.includes(name),
      },
      {
        key: 'upcoming',
        label: t('nav.upcoming'),
        to: { name: 'upcoming' },
        icon: 'clock',
        active: UPCOMING_ROUTES.includes(name),
      },
      {
        key: 'reports',
        label: t('nav.reports'),
        to: { name: 'reports' },
        icon: 'trendUp',
        active: REPORT_ROUTES.includes(name),
      },
    ];
  });
}
