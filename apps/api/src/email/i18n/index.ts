import type { Locale } from '../../common/locale.js';
import en from './en.js';
import fr from './fr.js';

const catalogs = { en, fr } satisfies Record<Locale, typeof en>;

export function emailCatalog(locale: Locale = 'en') {
  return catalogs[locale];
}
