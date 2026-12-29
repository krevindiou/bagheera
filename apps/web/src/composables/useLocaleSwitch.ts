import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { apiClient } from '../api/client';
import { setLocale } from '../i18n';
import { DEFAULT_LOCALE, isSupportedLocale, setStoredLocale, type Locale } from '../i18n/locales';
import { useSessionStore } from '../stores/session.store';
import { useToast } from './useToast';

// Shared by LanguageSwitcher.vue (signed out) and AccountMenu.vue.
export function useLocaleSwitch() {
  const route = useRoute();
  const router = useRouter();
  const session = useSessionStore();
  const { t } = useI18n();
  const { push: toast } = useToast();

  const current = computed<Locale>(() =>
    isSupportedLocale(route.params.locale) ? route.params.locale : DEFAULT_LOCALE,
  );

  async function choose(locale: Locale): Promise<void> {
    if (locale === current.value) return;

    // Before navigating: the router reloads the page on a failed import, which
    // would lose an unsaved form.
    try {
      await setLocale(locale);
    } catch (error) {
      console.error(error);
      toast(t('language.loadError'), 'error');
      return;
    }

    const oldPrefix = new RegExp(`^/${current.value}(?=[/?#]|$)`);
    setStoredLocale(locale);
    const query = { ...route.query };
    // Or signing in would switch back to the old language.
    if (typeof query.redirect === 'string') {
      query.redirect = query.redirect.replace(oldPrefix, `/${locale}`);
    }
    // The one navigation passing `locale` explicitly (see withLocale).
    await router.replace({
      name: route.name ?? undefined,
      params: { ...route.params, locale },
      query,
      hash: route.hash,
    });

    if (session.isAuthenticated) {
      const { response } = await apiClient.POST('/members/locale', { body: { locale } });
      if (response.ok) {
        session.setLocale(locale);
      } else {
        toast(t('language.genericError'), 'error');
      }
    }
  }

  return { current, choose };
}
