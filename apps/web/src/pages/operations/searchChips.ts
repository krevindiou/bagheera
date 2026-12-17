import { i18n } from '../../i18n';
import { formatAmountInput, formatDate } from '../../domain/money';
import { categoryLabel, paymentMethodName } from '../../domain/referenceData';
import type {
  AmountComparatorOperator,
  Category,
  PaymentMethod,
  SearchCriteria,
} from '../../domain/referenceData';
import { presetFor } from './periodPresets';

export type ChipKey =
  | 'thirdParty'
  | 'period'
  | 'type'
  | 'categories'
  | 'paymentMethods'
  | 'amount'
  | 'notes'
  | 'reconciled'
  | 'tags';

export interface SearchChip {
  key: ChipKey;
  label: string;
}

// The criteria fields each chip stands for.
const CHIP_FIELDS: Record<ChipKey, (keyof SearchCriteria)[]> = {
  thirdParty: ['thirdParty'],
  period: ['dateFrom', 'dateTo'],
  type: ['type'],
  categories: ['categoryIds'],
  paymentMethods: ['paymentMethodIds'],
  amount: ['amountComparators'],
  notes: ['notes'],
  reconciled: ['reconciled'],
  tags: ['tags'],
};

const OPERATOR_SYMBOLS: Record<AmountComparatorOperator, string> = {
  gt: '>',
  gte: '≥',
  lt: '<',
  lte: '≤',
  eq: '=',
};

// The server may send back '' or [] for an unset field.
function isSet(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return false;
  return !Array.isArray(value) || value.length > 0;
}

/** The criteria without its unset fields. */
export function compactCriteria(criteria: SearchCriteria): SearchCriteria {
  return Object.fromEntries(Object.entries(criteria).filter(([, value]) => isSet(value)));
}

export function isEmptyCriteria(criteria: SearchCriteria): boolean {
  return Object.keys(compactCriteria(criteria)).length === 0;
}

/** The criteria without the fields one chip stands for. */
export function withoutChip(criteria: SearchCriteria, key: ChipKey): SearchCriteria {
  const next = { ...compactCriteria(criteria) };
  for (const field of CHIP_FIELDS[key]) delete next[field];
  return next;
}

// Two names, then "+N".
function names(list: string[]): string {
  const shown = list.slice(0, 2).join(', ');
  return list.length > 2 ? `${shown} +${list.length - 2}` : shown;
}

/** One removable chip per active criterion, in the filter bar's order. */
export function searchChips(
  criteria: SearchCriteria,
  ctx: { categories: Category[]; paymentMethods: PaymentMethod[]; today: string },
): SearchChip[] {
  const { t } = i18n.global;
  const c = compactCriteria(criteria);
  const chips: SearchChip[] = [];
  if (c.thirdParty) {
    chips.push({
      key: 'thirdParty',
      label: t('operations.filters.chip.text', { text: c.thirdParty }),
    });
  }
  if (c.dateFrom || c.dateTo) {
    const preset = presetFor(c, ctx.today);
    let label: string;
    if (preset) label = t(`operations.filters.periods.${preset}`);
    else if (c.dateFrom && c.dateTo) {
      label = t('operations.filters.chip.range', {
        from: formatDate(c.dateFrom),
        to: formatDate(c.dateTo),
      });
    } else if (c.dateFrom)
      label = t('operations.filters.chip.from', { date: formatDate(c.dateFrom) });
    else label = t('operations.filters.chip.until', { date: formatDate(c.dateTo!) });
    chips.push({ key: 'period', label });
  }
  if (c.type) {
    chips.push({
      key: 'type',
      label: t(c.type === 'debit' ? 'operations.expense' : 'operations.income'),
    });
  }
  if (c.categoryIds) {
    const labels = c.categoryIds.map((id) => {
      const category = ctx.categories.find((cat) => cat.id === id);
      return category ? categoryLabel(category, ctx.categories) : '?';
    });
    chips.push({ key: 'categories', label: names(labels) });
  }
  if (c.paymentMethodIds) {
    chips.push({
      key: 'paymentMethods',
      label: names(c.paymentMethodIds.map((id) => paymentMethodName(id, ctx.paymentMethods))),
    });
  }
  if (c.amountComparators) {
    const [first, second] = c.amountComparators.map(
      (cmp) => `${OPERATOR_SYMBOLS[cmp.operator]} ${formatAmountInput(cmp.value)}`,
    );
    chips.push({
      key: 'amount',
      label: second ? t('operations.filters.chip.and', { a: first, b: second }) : first,
    });
  }
  if (c.notes)
    chips.push({ key: 'notes', label: t('operations.filters.chip.notes', { text: c.notes }) });
  if (c.reconciled !== undefined) {
    chips.push({
      key: 'reconciled',
      label: t(
        c.reconciled ? 'operations.filters.reconciledTrue' : 'operations.filters.reconciledFalse',
      ),
    });
  }
  if (c.tags) chips.push({ key: 'tags', label: c.tags.map((tag) => `#${tag}`).join(' ') });
  return chips;
}
