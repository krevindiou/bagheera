import { COUNTRY_CODES } from '@bagheera/reference-data';
import { i18n } from '../i18n';

// Registration's country dropdown: the shared ISO 3166-1 alpha-2 codes,
// named by `Intl.DisplayNames`.

export interface CountryOption {
  code: string;
  name: string;
}

const FALLBACK_COUNTRY = 'US';

// Not reactive: a locale switch mid-registration keeps the old names until
// the page is revisited.
export function getCountryOptions(): CountryOption[] {
  const regionNames = new Intl.DisplayNames([i18n.global.locale.value], { type: 'region' });

  return COUNTRY_CODES.map((code) => ({
    code,
    name: regionNames.of(code) ?? code,
  })).sort((a, b) => a.name.localeCompare(b.name));
}

// The zones of a country, where this browser can list them (Intl Locale Info:
// not in every browser, nor under its older `timeZones` getter name).
function zonesOf(code: string): string[] {
  const locale = new Intl.Locale(`und-${code}`) as Intl.Locale & {
    getTimeZones?: () => string[] | undefined;
  };
  return locale.getTimeZones?.() ?? [];
}

function regionOf(tag: string): string | undefined {
  try {
    return new Intl.Locale(tag).maximize().region;
  } catch {
    return undefined; // Unparsable/unsupported locale.
  }
}

// Sign-up's preselected country: the one whose zones include the browser's
// time zone, then the app locale's country, then the browser's, then US.
export function getDefaultCountry(
  options: CountryOption[],
  timeZone: string,
  locale: string,
): string {
  const offered = (code: string | undefined) =>
    code !== undefined && options.some((option) => option.code === code);
  const regions = [regionOf(locale), regionOf(navigator.language)];
  const listsZone = (code: string | undefined) =>
    offered(code) && zonesOf(code!).includes(timeZone);
  // The likely countries first: listing a country's zones costs ~0.3 ms, so
  // every one of them is scanned only when neither lists the zone.
  const byZone =
    regions.find(listsZone) ??
    options.find((option) => zonesOf(option.code).includes(timeZone))?.code;

  return [byZone, ...regions].find(offered) ?? FALLBACK_COUNTRY;
}
