import {
  createRouter,
  createWebHistory,
  type RouteLocationRaw,
  type RouteRecordRaw,
} from 'vue-router';
import { setupDocumentTitle } from '../composables/useDocumentTitle';
import { setLocale } from '../i18n';
import { detectLocale, isSupportedLocale, SUPPORTED_LOCALES } from '../i18n/locales';
import { useSessionStore } from '../stores/session.store';
import { safeRedirect } from './safeRedirect';

declare module 'vue-router' {
  interface RouteMeta {
    // i18n key for this route's document title; a page may override it
    // (see `usePageTitle`) with something more specific, e.g. an account name.
    titleKey?: string;
  }
}

// Every path lives under `/:locale`, constrained to SUPPORTED_LOCALES so an
// unsupported value falls through to the catch-all.
const localePattern = SUPPORTED_LOCALES.join('|');

const routes: RouteRecordRaw[] = [
  // The auth guard sends a signed-out visitor on to sign-in.
  { path: '/', redirect: () => `/${detectLocale()}/home` },
  {
    path: `/:locale(${localePattern})`,
    children: [
      { path: '', redirect: (to) => ({ name: 'home', params: to.params }) },
      {
        path: 'sign-in',
        name: 'sign-in',
        component: () => import('../pages/auth/SignInPage.vue'),
        meta: { guestOnly: true, titleKey: 'auth.signIn.title' },
      },
      {
        path: 'register',
        name: 'register',
        component: () => import('../pages/auth/RegisterPage.vue'),
        meta: { guestOnly: true, titleKey: 'auth.register.title' },
      },
      {
        path: 'activate',
        name: 'activate',
        component: () => import('../pages/auth/ActivatePage.vue'),
        meta: { titleKey: 'auth.activate.title' },
      },
      {
        path: 'confirm-email-change',
        name: 'confirm-email-change',
        component: () => import('../pages/auth/ConfirmEmailChangePage.vue'),
        // Session known before mounting: learning it afterwards swaps the
        // layout, remounting the page once its one-time key is gone.
        meta: { restoresSession: true, titleKey: 'auth.confirmEmailChange.title' },
      },
      {
        path: 'home',
        name: 'home',
        component: () => import('../pages/dashboard/DashboardPage.vue'),
        meta: { requiresAuth: true, titleKey: 'dashboard.title' },
      },
      {
        path: 'accounts',
        name: 'accounts',
        component: () => import('../pages/accounts/AccountsPage.vue'),
        meta: { requiresAuth: true, titleKey: 'accounts.title' },
      },
      {
        path: 'operations',
        name: 'operations-home',
        component: () => import('../pages/operations/OperationsHome.vue'),
        meta: { requiresAuth: true, titleKey: 'operations.title' },
      },
      {
        path: 'accounts/:accountId/operations',
        name: 'operations',
        component: () => import('../pages/operations/OperationsPage.vue'),
        // The page overrides this with the account name once it's known
        // (see `usePageTitle` in OperationsPage.vue).
        meta: { requiresAuth: true, titleKey: 'operations.title' },
      },
      {
        // From anywhere; an account's own page passes the account.
        path: 'import/:accountId?',
        name: 'import',
        component: () => import('../pages/operations/ImportPage.vue'),
        meta: { requiresAuth: true, titleKey: 'operations.import.title' },
      },
      {
        // The address the import had before it became a global action.
        path: 'accounts/:accountId/import',
        redirect: (to) => ({ name: 'import', params: to.params }),
      },
      {
        path: 'accounts/:accountId/schedulers',
        name: 'schedulers',
        component: () => import('../pages/schedulers/SchedulersPage.vue'),
        // Same account-name override as operations.
        meta: { requiresAuth: true, titleKey: 'schedulers.title' },
      },
      {
        path: 'upcoming',
        name: 'upcoming',
        component: () => import('../pages/schedulers/UpcomingPage.vue'),
        meta: { requiresAuth: true, titleKey: 'upcoming.title' },
      },
      {
        // Before any `reports/:id/…`, so `new` is never read as an id.
        path: 'reports/new',
        name: 'reports-new',
        component: () => import('../pages/reports/ReportEditorPage.vue'),
        meta: { requiresAuth: true, titleKey: 'reports.createTitle' },
      },
      {
        path: 'reports/:id/edit',
        name: 'reports-edit',
        component: () => import('../pages/reports/ReportEditorPage.vue'),
        meta: { requiresAuth: true, titleKey: 'reports.editTitle' },
      },
      {
        path: 'reports',
        name: 'reports',
        component: () => import('../pages/reports/ReportsPage.vue'),
        meta: { requiresAuth: true, titleKey: 'reports.title' },
      },
      {
        path: 'settings',
        redirect: (to) => ({ name: 'settings-profile', params: to.params }),
      },
      {
        path: 'settings/profile',
        name: 'settings-profile',
        component: () => import('../pages/settings/ProfilePage.vue'),
        meta: { requiresAuth: true, titleKey: 'settings.profile.title' },
      },
      {
        path: 'settings/passkeys',
        name: 'settings-passkeys',
        component: () => import('../pages/settings/PasskeysPage.vue'),
        meta: { requiresAuth: true, titleKey: 'settings.passkeys.title' },
      },
      {
        path: 'settings/sessions',
        name: 'settings-sessions',
        component: () => import('../pages/settings/SessionsPage.vue'),
        meta: { requiresAuth: true, titleKey: 'settings.sessions.title' },
      },
      {
        path: 'settings/label-corrections',
        name: 'settings-label-corrections',
        component: () => import('../pages/settings/LabelCorrectionsPage.vue'),
        meta: { requiresAuth: true, titleKey: 'settings.labelCorrections.title' },
      },
      {
        path: 'settings/data',
        name: 'settings-data',
        component: () => import('../pages/settings/DataPage.vue'),
        meta: { requiresAuth: true, titleKey: 'settings.data.title' },
      },
      {
        // Unnamed, like the catch-all below, so safeRedirect never lands here.
        path: ':pathMatch(.*)*',
        component: () => import('../pages/NotFoundPage.vue'),
        // Open to anyone, but a signed-in member reloading a mistyped URL
        // still gets their top bar.
        meta: { restoresSession: true, titleKey: 'notFound.title' },
      },
    ],
  },
  { path: '/:pathMatch(.*)*', redirect: () => `/${detectLocale()}/home` },
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
  // Back/forward restores the position; a new page starts at the top; a
  // query change on the same page (filters, the chosen report) stays put.
  scrollBehavior: (to, from, saved) => saved ?? (to.path === from.path ? false : { top: 0 }),
});

// Call sites navigate by name only, so `push`/`replace`/`resolve` fill in
// the current (or detected) locale when a target omits it; an explicit
// `params.locale` (the language switcher) is left alone.
function withLocale(to: RouteLocationRaw): RouteLocationRaw {
  if (typeof to === 'string' || !('name' in to) || !to.name) {
    return to;
  }
  if (to.params && 'locale' in to.params) {
    return to;
  }
  const current = router.currentRoute.value.params.locale;
  const locale = isSupportedLocale(current) ? current : detectLocale();
  return { ...to, params: { ...to.params, locale } };
}

const rawPush = router.push.bind(router);
const rawReplace = router.replace.bind(router);
const rawResolve = router.resolve.bind(router);
router.push = (to: RouteLocationRaw) => rawPush(withLocale(to));
router.replace = (to: RouteLocationRaw) => rawReplace(withLocale(to));
router.resolve = (to: RouteLocationRaw, currentLocation?: never) =>
  rawResolve(withLocale(to), currentLocation);

router.beforeEach(async (to) => {
  const locale = to.params.locale;
  if (typeof locale === 'string' && isSupportedLocale(locale)) {
    await setLocale(locale);
  }

  const { requiresAuth, guestOnly, restoresSession } = to.meta;
  if (!requiresAuth && !guestOnly && !restoresSession) {
    return true;
  }
  // Sign-in sends the member back to the page they asked for; home is
  // where it lands anyway.
  const toSignIn = {
    name: 'sign-in',
    params: { locale },
    ...(to.name === 'home' ? {} : { query: { redirect: to.fullPath } }),
  };
  // No active Pinia counts as signed out.
  let store: ReturnType<typeof useSessionStore>;
  try {
    store = useSessionStore();
  } catch {
    return requiresAuth ? toSignIn : true;
  }
  // After a reload, or a member read that got no answer, wait to learn
  // whether the session cookie is still valid.
  // If the API doesn't answer, the member stays unknown (signed out) and
  // `restored` stays false: a guarded page still falls back to sign-in, but
  // that hop probes again, so a passing hiccup sends a signed-in member
  // straight back. Sign-in itself renders either way, so this can't loop.
  if (!store.restored) {
    await store.restore();
  }
  // The target's locale, not withLocale's current-route fallback.
  if (guestOnly) {
    if (!store.isAuthenticated) return true;
    return safeRedirect(router, to.query.redirect) ?? { name: 'home', params: { locale } };
  }
  if (requiresAuth) {
    return store.isAuthenticated ? true : toSignIn;
  }
  return true;
});

// A release removes the files an open tab still asks for; a failing first load must not loop.
let failedImport: unknown;
window.addEventListener('vite:preloadError', (event) => {
  failedImport = event.payload;
});
router.onError((error, to, from) => {
  if (error === failedImport && from.matched.length > 0) {
    window.location.assign(to.fullPath);
  } else {
    // vue-router no longer logs errors once a handler is registered.
    console.error(error);
  }
});

setupDocumentTitle(router);
