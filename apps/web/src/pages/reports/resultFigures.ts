import type {
  ReportBreakdown,
  ReportDisplay,
  ReportMeasure,
  ReportPeriod,
} from '@bagheera/reference-data';
import { formatPeriodLabel } from '../../components/periodLabel';
import { formatDate, formatSignedMoney } from '../../domain/money';
import type { Locale } from '../../i18n/locales';
import { referenceName } from '../../i18n/referenceNames';
import type { BreakdownItem, CurrencyResult, PeriodPoint } from './reports.types';

export interface Figure {
  key: string;
  label: string;
  value: string;
  // A "+" amount, shown in credit green; anything else is ink, never red.
  tone?: 'credit';
}

type Translate = (key: string, named?: Record<string, unknown>, plural?: number) => string;

export interface FiguresContext {
  display: ReportDisplay;
  measure: ReportMeasure;
  period: ReportPeriod | null;
  breakdownBy?: ReportBreakdown | null;
}

// Result amounts are positive for expense and income, signed for net: an
// expense reads "−", income "+", a net by its own sign.
export function formatMeasure(
  minorUnits: number,
  measure: ReportMeasure,
  currency: string,
): string {
  return formatSignedMoney(measure === 'expense' ? -minorUnits : minorUnits, currency);
}

function money(minorUnits: number, measure: ReportMeasure, currency: string) {
  const value = formatMeasure(minorUnits, measure, currency);
  return measure !== 'expense' && minorUnits > 0 ? { value, tone: 'credit' as const } : { value };
}

// A chart's periods as data-table rows, the current one named "in progress",
// and each point's tooltip (the chart names its period itself).
export function periodRows(
  points: PeriodPoint[],
  ctx: { measure: ReportMeasure; period: ReportPeriod },
  currency: string,
  t: (key: string) => string,
  locale: string,
): { label: string; value: string; tooltip: string }[] {
  const inProgress = ` (${t('reports.inProgress')})`;
  return points.map((point) => {
    const label = formatPeriodLabel(point.period, locale as Locale, ctx.period);
    const value = formatMeasure(point.value, ctx.measure, currency);
    return point.partial
      ? { label: label + inProgress, value, tooltip: value + inProgress }
      : { label, value, tooltip: value };
  });
}

// A breakdown item's name. Categories and payment methods are stored in
// English, so translated; third parties and accounts are the member's own words.
export function breakdownItemLabel(
  item: BreakdownItem,
  measure: ReportMeasure,
  breakdownBy: ReportBreakdown | null | undefined,
  t: (key: string) => string,
): string {
  if (item.kind === 'uncategorized') return t('reports.uncategorized');
  if (item.kind === 'rest') {
    return t(measure === 'income' ? 'reports.otherIncome' : 'reports.otherExpenses');
  }
  if (item.label === null || item.label === '') return t('reports.noThirdParty');
  if (breakdownBy === 'payment_method') return referenceName('paymentMethods', item.label);
  if (breakdownBy === 'category' || breakdownBy === 'parent_category') {
    return referenceName('categories', item.label);
  }
  return item.label;
}

/** The figures above a currency's chart, per the display. */
export function resultFigures(
  result: CurrencyResult,
  ctx: FiguresContext,
  t: Translate,
  locale: string,
): Figure[] {
  const { currency, figures } = result;
  const { measure } = ctx;
  const total = {
    key: 'total',
    label: t('reports.figures.total'),
    ...money(figures.total, measure, currency),
  };

  switch (ctx.display) {
    case 'periodic': {
      const period = ctx.period ?? 'month';
      const list: Figure[] = [total];
      if (figures.averagePerPeriod != null) {
        list.push({
          key: 'average',
          label: t(`reports.figures.averagePer.${period}`),
          ...money(figures.averagePerPeriod, measure, currency),
        });
      }
      if (figures.lastCompletePeriod) {
        list.push({
          key: 'lastCompletePeriod',
          label: formatPeriodLabel(figures.lastCompletePeriod.period, locale as Locale, period),
          ...money(figures.lastCompletePeriod.value, measure, currency),
        });
      }
      return list;
    }
    case 'cumulative': {
      const count = figures.periodCount ?? 0;
      return [
        { ...total, label: t('reports.figures.totalToDate') },
        {
          key: 'periodCount',
          label: t('reports.figures.over'),
          value: t(`reports.figures.periodCount.${ctx.period ?? 'month'}`, { n: count }, count),
        },
      ];
    }
    case 'breakdown': {
      const { biggest } = figures;
      if (!biggest) return [total];
      return [
        total,
        {
          key: 'biggest',
          label: t('reports.figures.biggest', {
            label: breakdownItemLabel(biggest, measure, ctx.breakdownBy, t),
          }),
          ...money(biggest.value, measure, currency),
        },
      ];
    }
    case 'total': {
      if (!result.total) return [total];
      return [
        total,
        {
          key: 'count',
          label: t('reports.figures.operations'),
          value: new Intl.NumberFormat(locale).format(result.total.count),
        },
        {
          key: 'dates',
          label: t('reports.figures.dates'),
          value: `${formatDate(result.total.firstDate)} – ${formatDate(result.total.lastDate)}`,
        },
      ];
    }
  }
}

// The homepage card's one figure: a periodic expense or income's last
// complete period, a periodic net's average, otherwise the total.
export function mainFigure(figures: Figure[], ctx: FiguresContext): Figure {
  const key =
    ctx.display !== 'periodic' ? 'total' : ctx.measure === 'net' ? 'average' : 'lastCompletePeriod';
  return figures.find((figure) => figure.key === key) ?? figures[0];
}
