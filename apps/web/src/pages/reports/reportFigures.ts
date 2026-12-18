import type { PeriodGrouping, ReportType } from '@bagheera/reference-data';
import { formatPeriodLabel } from '../../components/periodLabel';
import { formatMoney, formatSignedMoney } from '../../domain/money';
import { i18n } from '../../i18n';
import { referenceName } from '../../i18n/referenceNames';
import type { ReportChartData, ReportDistributionLabelSeries } from './reports.types';

export interface Figure {
  key: string;
  label: string;
  value: string;
}

export interface FigureGroup {
  currency: string;
  figures: Figure[];
}

type Translate = (key: string, params?: Record<string, unknown>) => string;
type Point = { period: string; value: number };

const total = (points: Point[]) => points.reduce((sum, p) => sum + p.value, 0);

// The latest period with an amount: the series are zero-filled, and periods
// are ISO-like, so they sort as text.
const last = (points: Point[]) =>
  points.reduce<Point | null>(
    (latest, p) => (p.value !== 0 && (!latest || p.period > latest.period) ? p : latest),
    null,
  );

/**
 * Two or three figures above a report's chart, one group per currency:
 * amounts in different currencies are never added together.
 */
export function reportFigures(
  report: { kind: ReportType; periodGrouping: PeriodGrouping; data: ReportChartData },
  t: Translate,
): FigureGroup[] {
  const { data } = report;
  if (data.kind === 'series') {
    if (data.series.hidden) return [];
    return data.series.series.map(({ currency, debit, credit }) => {
      if (report.kind === 'average') {
        const periodOf = (point: Point) =>
          report.periodGrouping === 'all'
            ? ''
            : `, ${formatPeriodLabel(point.period, i18n.global.locale.value, report.periodGrouping)}`;
        const sides = [
          ['averageExpense', last(debit)],
          ['averageIncome', last(credit)],
        ] as const;
        return {
          currency,
          figures: sides.flatMap(([key, point]) =>
            point
              ? [
                  {
                    key,
                    label: `${t(`reports.figures.${key}`)}${periodOf(point)}`,
                    value: formatMoney(point.value, currency),
                  },
                ]
              : [],
          ),
        };
      }
      const expenses = total(debit);
      const income = total(credit);
      return {
        currency,
        figures: [
          {
            key: 'expenses',
            label: t('reports.figures.expenses'),
            value: formatSignedMoney(-expenses, currency),
          },
          {
            key: 'income',
            label: t('reports.figures.income'),
            value: formatSignedMoney(income, currency),
          },
          {
            key: 'net',
            label: t('reports.figures.net'),
            value: formatSignedMoney(income - expenses, currency),
          },
        ],
      };
    });
  }

  const distribution = data.distribution;
  if (distribution.hidden) return [];
  const nameOf = (label: string) =>
    distribution.dataGrouping === 'third_party'
      ? label
      : referenceName(
          distribution.dataGrouping === 'category' ? 'categories' : 'paymentMethods',
          label,
        );
  return distribution.series
    .filter((s) => s.debit.length > 0 || s.credit.length > 0)
    .map(({ currency, debit, credit }) => {
      // Expenses first; a report of income only speaks of income.
      const [side, labels]: ['Expense' | 'Income', ReportDistributionLabelSeries[]] =
        debit.length > 0 ? ['Expense', debit] : ['Income', credit];
      const totals = labels.map((s) => ({ label: s.label, amount: total(s.points) }));
      // The null "Other" bucket folds many labels: never the biggest one.
      const biggest = totals
        .filter((s) => s.label !== null)
        .reduce<{ label: string | null; amount: number } | null>(
          (top, s) => (!top || s.amount > top.amount ? s : top),
          null,
        );
      const figures: Figure[] = [
        {
          key: `total${side === 'Expense' ? 'Expenses' : 'Income'}`,
          label: t(`reports.figures.total${side === 'Expense' ? 'Expenses' : 'Income'}`),
          value: formatMoney(
            totals.reduce((sum, s) => sum + s.amount, 0),
            currency,
          ),
        },
      ];
      if (biggest?.label) {
        figures.push({
          key: `biggest${side}`,
          label: t(`reports.figures.biggest${side}`, { label: nameOf(biggest.label) }),
          value: formatMoney(biggest.amount, currency),
        });
      }
      return { currency, figures };
    });
}
