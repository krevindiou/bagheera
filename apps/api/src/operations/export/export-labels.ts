import type { EntryType } from '@bagheera/reference-data';
import type { Locale } from '../../common/locale.js';

// The export's own words, in the member's locale: the file is read in a
// spreadsheet first, and only mapped once by another tool.
interface ExportLabels {
  headers: readonly string[];
  types: Record<EntryType, string>;
}

export const EXPORT_LABELS: Record<Locale, ExportLabels> = {
  en: {
    headers: [
      'Date',
      'Bank',
      'Account',
      'Currency',
      'Type',
      'Amount',
      'Third party',
      'Category',
      'Payment method',
      'Transfer account',
      'Reconciled',
      'Notes',
      'Tags',
    ],
    types: { debit: 'Debit', credit: 'Credit' },
  },
  fr: {
    headers: [
      'Date',
      'Banque',
      'Compte',
      'Devise',
      'Type',
      'Montant',
      'Tiers',
      'Catégorie',
      'Moyen de paiement',
      'Compte du virement',
      'Rapprochée',
      'Notes',
      'Tags',
    ],
    types: { debit: 'Débit', credit: 'Crédit' },
  },
};
