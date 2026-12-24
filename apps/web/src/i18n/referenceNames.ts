import { referenceNameIn, type ReferenceKind } from '@bagheera/reference-data';
import { i18n } from './index';

// Reference data is stored in English; its names per locale live in
// @bagheera/reference-data, shared with the API's CSV export.
export function referenceName(kind: ReferenceKind, name: string): string {
  return referenceNameIn(i18n.global.locale.value, kind, name);
}
