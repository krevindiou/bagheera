import { referenceSlug, type ReferenceKind } from '@bagheera/reference-data';
import { i18n } from './index';

// Reference data is stored in English and translated by the catalog the
// locales take from @bagheera/reference-data, falling back to the name itself.
export function referenceName(kind: ReferenceKind, name: string): string {
  const key = `referenceData.${kind}.${referenceSlug(name)}`;
  return i18n.global.te(key) ? i18n.global.t(key) : name;
}
