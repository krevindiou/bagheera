import { LocaleField } from '../../common/dto-fields.js';
import type { Locale } from '../../common/locale.js';

export class UpdateLocaleDto {
  @LocaleField()
  locale!: Locale;
}
