// The fixed demo dataset a worktree's database gets (see demo.ts): plain data,
// free of any DB dependency so it unit-tests without Postgres. Dates are
// relative to `today` and amounts to how many months ago they fall, so every
// worktree created on one day gets the same data, and the history always
// reaches past the charts' 24-month range.
import {
  PAYMENT_METHOD_ID,
  REPORT_BREAKDOWN_LIMIT,
  type EntryType,
  type FrequencyUnit,
  type ReportBreakdown,
  type ReportDisplay,
  type ReportMeasure,
  type ReportPeriod,
  type ReportRange,
} from '@bagheera/reference-data';
import { toMinorUnits, type MinorUnits } from '../../common/money.js';

/** A seeded category, by its English name: `['Food', 'Groceries']` or `['Salary']`. */
export type CategoryPath = readonly [string] | readonly [string, string];

type AccountKey =
  | 'checking'
  | 'savings'
  | 'joint'
  | 'vacation'
  | 'card'
  | 'investment'
  | 'usd'
  | 'old';

export interface DemoEntry {
  type: EntryType;
  amount: MinorUnits;
  paymentMethodId: string;
  thirdParty: string;
  /** Null for a transfer between two demo accounts, or a cash withdrawal. */
  category: CategoryPath | null;
  valueDate: string;
}

export interface DemoOperation extends DemoEntry {
  reconciled: boolean;
  tags: string[];
}

export interface DemoScheduler extends DemoEntry {
  /** Another account of the plan, for a transfer between two of them. */
  transferAccount: AccountKey | null;
  frequencyUnit: FrequencyUnit;
  frequencyValue: number;
  limitDate: string | null;
}

export interface DemoAccount {
  key: AccountKey;
  name: string;
  currency: string;
  closed: boolean;
  openingBalance: { amount: MinorUnits; valueDate: string };
  operations: DemoOperation[];
  schedulers: DemoScheduler[];
}

export interface DemoBank {
  name: string;
  closed: boolean;
  accounts: DemoAccount[];
}

export interface DemoReport {
  title: string;
  measure: ReportMeasure;
  display: ReportDisplay;
  period: ReportPeriod | null;
  breakdownBy: ReportBreakdown | null;
  breakdownLimit: number | null;
  range: ReportRange;
  dateFrom: string | null;
  homepage: boolean;
  /** Empty: every account. */
  accounts: AccountKey[];
  /** Empty: every category. */
  categories: CategoryPath[];
  tags: string[];
}

export interface DemoPlan {
  banks: DemoBank[];
  reports: DemoReport[];
}

const DAY_MS = 86_400_000;

/** `today` shifted back by `days`, as an ISO calendar date. */
export function daysBefore(today: string, days: number): string {
  return new Date(Date.parse(`${today}T00:00:00Z`) - days * DAY_MS).toISOString().slice(0, 10);
}

/** Day `day` (1–28, so no month clamps it) of the month `months` before `today`'s. */
export function dayOfMonthBefore(today: string, months: number, day: number): string {
  const [year, month] = today.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 - months, day)).toISOString().slice(0, 10);
}

/** Months of operations: more than the charts' longest fixed range (24), so "all time" differs. */
export const HISTORY_MONTHS = 30;

// Operations within this many days of today are left unreconciled, as a
// member who has not checked the latest statement yet would have them.
const UNRECONCILED_DAYS = 10;

const HOLIDAYS_TAG = 'holidays';
const KITCHEN_TAG = 'kitchen';

// A number in [0, 1) drawn from integers: varied amounts and days, the same on every run.
function noise(...keys: number[]): number {
  let hash = 2166136261;
  for (const key of keys) {
    hash = Math.imul(hash ^ key, 16777619);
  }
  hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
  return ((hash ^ (hash >>> 12)) >>> 0) / 4294967296;
}

const PM = PAYMENT_METHOD_ID;

/** One kind of everyday operation, repeated over the history. */
interface Habit {
  account: AccountKey;
  type: EntryType;
  /** Taken in turn, one per occurrence. */
  thirdParties: readonly string[];
  category: CategoryPath | null;
  paymentMethodId: string;
  /** Typical amount, varied by ±`spread` (a fraction of it). */
  amount: number;
  spread: number;
  /** Occurrences in each month it happens. */
  times: number;
  /** Every how many months it happens (default 1); ignored with `inMonths`. */
  everyMonths?: number;
  /** Calendar months (1–12) it happens in, instead of `everyMonths`. */
  inMonths?: readonly number[];
  /** Months ago it happens between, oldest first (default: the whole history). */
  window?: readonly [number, number];
  tags?: readonly string[];
}

const HABITS: readonly Habit[] = [
  // Checking: everyday card spending.
  {
    account: 'checking',
    type: 'debit',
    thirdParties: ['Fresh Market', 'Green Grocer'],
    category: ['Food', 'Groceries'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 65,
    spread: 0.35,
    times: 4,
  },
  {
    account: 'checking',
    type: 'debit',
    thirdParties: ['Corner Bakery'],
    category: ['Food', 'Bakery'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 6.5,
    spread: 0.3,
    times: 3,
  },
  {
    account: 'checking',
    type: 'debit',
    thirdParties: ['Bean There Café'],
    category: ['Food', 'Coffee and snacks'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 4.2,
    spread: 0.2,
    times: 4,
  },
  {
    account: 'checking',
    type: 'debit',
    thirdParties: ["Luigi's Trattoria", 'Golden Dragon', 'The Burger Joint', 'Sushi Hana'],
    category: ['Food', 'Restaurants'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 38,
    spread: 0.4,
    times: 2,
  },
  {
    account: 'checking',
    type: 'debit',
    thirdParties: ['Shell', 'BP'],
    category: ['Transport', 'Fuel'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 58,
    spread: 0.25,
    times: 2,
  },
  {
    account: 'checking',
    type: 'debit',
    thirdParties: ['Metro Transit'],
    category: ['Transport', 'Public transport'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 25,
    spread: 0.2,
    times: 1,
  },
  {
    account: 'checking',
    type: 'debit',
    thirdParties: ['City Pharmacy'],
    category: ['Health', 'Pharmacy'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 22,
    spread: 0.5,
    times: 1,
    everyMonths: 2,
  },
  {
    account: 'checking',
    type: 'debit',
    thirdParties: ['Dr. Patel'],
    category: ['Health', 'Doctor'],
    paymentMethodId: PM.CHECK_DEBIT,
    amount: 60,
    spread: 0,
    times: 1,
    everyMonths: 4,
  },
  {
    account: 'checking',
    type: 'debit',
    thirdParties: ['ATM withdrawal'],
    category: null,
    paymentMethodId: PM.CASH_WITHDRAWAL,
    amount: 80,
    spread: 0.25,
    times: 1,
  },
  {
    account: 'checking',
    type: 'debit',
    thirdParties: ['Amazon'],
    category: ['Shopping', 'Electronics'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 40,
    spread: 0.6,
    times: 1,
  },
  {
    account: 'checking',
    type: 'debit',
    thirdParties: ['Urban Threads'],
    category: ['Shopping', 'Clothing'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 70,
    spread: 0.4,
    times: 1,
    everyMonths: 2,
  },
  {
    account: 'checking',
    type: 'debit',
    thirdParties: ['Sharp Cuts'],
    category: ['Shopping', 'Beauty and personal care'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 30,
    spread: 0,
    times: 1,
    everyMonths: 2,
  },
  {
    account: 'checking',
    type: 'debit',
    thirdParties: ['Starlight Cinema'],
    category: ['Leisure', 'Culture and shows'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 24,
    spread: 0.3,
    times: 1,
  },
  {
    account: 'checking',
    type: 'debit',
    thirdParties: ['Toy Kingdom', 'Book Nook'],
    category: ['Gifts and donations', 'Gifts'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 60,
    spread: 0.4,
    times: 2,
    inMonths: [12],
  },
  {
    account: 'checking',
    type: 'credit',
    thirdParties: ['Health insurance refund'],
    category: ['Refunds', 'Health reimbursement'],
    paymentMethodId: PM.TRANSFER_CREDIT,
    amount: 25,
    spread: 0.5,
    times: 1,
    everyMonths: 3,
  },
  {
    account: 'checking',
    type: 'credit',
    thirdParties: ['Tax Office refund'],
    category: ['Refunds', 'Tax refund'],
    paymentMethodId: PM.TRANSFER_CREDIT,
    amount: 340,
    spread: 0.3,
    times: 1,
    inMonths: [6],
  },
  {
    account: 'checking',
    type: 'credit',
    thirdParties: ['Gift from family'],
    category: ['Gifts received'],
    paymentMethodId: PM.CHECK_CREDIT,
    amount: 100,
    spread: 0,
    times: 1,
    inMonths: [4],
  },
  {
    account: 'checking',
    type: 'credit',
    thirdParties: ['eBay sale'],
    category: ['Resale'],
    paymentMethodId: PM.TRANSFER_CREDIT,
    amount: 60,
    spread: 0.5,
    times: 1,
    everyMonths: 5,
  },
  // Checking: a monthly freelance side income, the month's biggest entry.
  {
    account: 'checking',
    type: 'credit',
    thirdParties: ['Studio Nord'],
    category: ['Self-employment income'],
    paymentMethodId: PM.TRANSFER_CREDIT,
    amount: 650,
    spread: 0.3,
    times: 1,
  },
  // Joint account: the household.
  {
    account: 'joint',
    type: 'debit',
    thirdParties: ['Costco'],
    category: ['Food', 'Groceries'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 95,
    spread: 0.3,
    times: 2,
  },
  {
    account: 'joint',
    type: 'debit',
    thirdParties: ['Home Depot'],
    category: ['Housing', 'Home maintenance'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 85,
    spread: 0.5,
    times: 1,
    everyMonths: 3,
  },
  {
    account: 'joint',
    type: 'debit',
    thirdParties: ['Pet Palace'],
    category: ['Pets', 'Pet food'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 35,
    spread: 0.2,
    times: 1,
  },
  // Credit card: online spending and the summer trip.
  {
    account: 'card',
    type: 'debit',
    thirdParties: ['Steam'],
    category: ['Leisure', 'Games'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 18,
    spread: 0.5,
    times: 1,
  },
  {
    account: 'card',
    type: 'debit',
    thirdParties: ['Uber'],
    category: ['Transport', 'Taxi and ride-hailing'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 16,
    spread: 0.4,
    times: 2,
  },
  {
    account: 'card',
    type: 'debit',
    thirdParties: ['SkyWays Airlines'],
    category: ['Travel', 'Flights and trains'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 420,
    spread: 0.2,
    times: 1,
    inMonths: [7],
    tags: [HOLIDAYS_TAG],
  },
  {
    account: 'card',
    type: 'debit',
    thirdParties: ['Hotel Bellevue'],
    category: ['Travel', 'Accommodation'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 560,
    spread: 0.2,
    times: 1,
    inMonths: [7],
    tags: [HOLIDAYS_TAG],
  },
  {
    account: 'card',
    type: 'debit',
    thirdParties: ['Coastal Car Rental'],
    category: ['Travel', 'Car rental'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 180,
    spread: 0.2,
    times: 1,
    inMonths: [7],
    tags: [HOLIDAYS_TAG],
  },
  // Investment account: buying fund shares each quarter.
  {
    account: 'investment',
    type: 'debit',
    thirdParties: ['Global Index Fund'],
    category: ['Savings and investments', 'Investments'],
    paymentMethodId: PM.TRANSFER_DEBIT,
    amount: 600,
    spread: 0,
    times: 1,
    everyMonths: 3,
  },
  // USD account: online purchases and freelance income.
  {
    account: 'usd',
    type: 'debit',
    thirdParties: ['Amazon.com'],
    category: ['Shopping', 'Electronics'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 42,
    spread: 0.6,
    times: 1,
  },
  {
    account: 'usd',
    type: 'credit',
    thirdParties: ['Freelance client'],
    category: ['Self-employment income'],
    paymentMethodId: PM.TRANSFER_CREDIT,
    amount: 450,
    spread: 0.2,
    times: 1,
    everyMonths: 4,
  },
  // The closed account, used for the first months only.
  {
    account: 'old',
    type: 'debit',
    thirdParties: ['Fresh Market'],
    category: ['Food', 'Groceries'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 60,
    spread: 0.3,
    times: 3,
    window: [HISTORY_MONTHS - 1, HISTORY_MONTHS - 6],
  },
  {
    account: 'old',
    type: 'debit',
    thirdParties: ['Shell'],
    category: ['Transport', 'Fuel'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 55,
    spread: 0.2,
    times: 1,
    window: [HISTORY_MONTHS - 1, HISTORY_MONTHS - 6],
  },
  // Joint account: the kitchen renovation, a few months back. Last, so the
  // habits above keep their noise keys.
  {
    account: 'joint',
    type: 'debit',
    thirdParties: ['Kitchen Works', 'Home Depot'],
    category: ['Housing', 'Home maintenance'],
    paymentMethodId: PM.CREDIT_CARD,
    amount: 450,
    spread: 0.3,
    times: 1,
    window: [8, 6],
    tags: [KITCHEN_TAG],
  },
];

const round2 = (value: number) => Math.round(value * 100) / 100;

function habitOperations(today: string): Map<AccountKey, DemoOperation[]> {
  const byAccount = new Map<AccountKey, DemoOperation[]>();
  const unreconciledFrom = daysBefore(today, UNRECONCILED_DAYS);
  for (let monthsAgo = HISTORY_MONTHS - 1; monthsAgo >= 0; monthsAgo--) {
    const calendarMonth = Number(dayOfMonthBefore(today, monthsAgo, 1).slice(5, 7));
    HABITS.forEach((habit, h) => {
      const [oldest, newest] = habit.window ?? [HISTORY_MONTHS - 1, 0];
      const happens = habit.inMonths
        ? habit.inMonths.includes(calendarMonth)
        : monthsAgo % (habit.everyMonths ?? 1) === 0;
      if (!happens || monthsAgo > oldest || monthsAgo < newest) return;
      for (let k = 0; k < habit.times; k++) {
        const day = Math.min(
          28,
          1 + Math.floor(((k + noise(h, monthsAgo, k, 1)) * 28) / habit.times),
        );
        const valueDate = dayOfMonthBefore(today, monthsAgo, day);
        if (valueDate > today) continue;
        const factor = 1 + habit.spread * (2 * noise(h, monthsAgo, k, 2) - 1);
        const operations = byAccount.get(habit.account) ?? [];
        operations.push({
          type: habit.type,
          amount: toMinorUnits(round2(habit.amount * factor)),
          paymentMethodId: habit.paymentMethodId,
          thirdParty: habit.thirdParties[(monthsAgo * habit.times + k) % habit.thirdParties.length],
          category: habit.category,
          valueDate,
          reconciled: valueDate < unreconciledFrom,
          tags: [...(habit.tags ?? [])],
        });
        byAccount.set(habit.account, operations);
      }
    });
  }
  return byAccount;
}

/** The demo banks, accounts, operations, schedulers and reports, dated relative to `today` (ISO date). */
export function demoPlan(today: string): DemoPlan {
  const openedOn = dayOfMonthBefore(today, HISTORY_MONTHS, 1);
  // The first occurrence, in the oldest month of the history (or `monthsAgo`).
  const firstOn = (day: number, monthsAgo = HISTORY_MONTHS - 1) =>
    dayOfMonthBefore(today, monthsAgo, day);
  // The first occurrence in calendar month `month` (1–12) within the history.
  const firstIn = (month: number, day: number) => {
    let monthsAgo = HISTORY_MONTHS - 1;
    while (Number(dayOfMonthBefore(today, monthsAgo, 1).slice(5, 7)) !== month) monthsAgo--;
    return firstOn(day, monthsAgo);
  };
  const schedule = (
    type: EntryType,
    thirdParty: string,
    amount: number,
    paymentMethodId: string,
    category: CategoryPath | null,
    valueDate: string,
    options: Partial<
      Pick<DemoScheduler, 'transferAccount' | 'frequencyUnit' | 'frequencyValue' | 'limitDate'>
    > = {},
  ): DemoScheduler => ({
    type,
    amount: toMinorUnits(amount),
    paymentMethodId,
    thirdParty,
    category,
    valueDate,
    transferAccount: null,
    frequencyUnit: 'month',
    frequencyValue: 1,
    limitDate: null,
    ...options,
  });
  const transfer = (thirdParty: string, amount: number, to: AccountKey, day: number) =>
    schedule('debit', thirdParty, amount, PM.TRANSFER_DEBIT, null, firstOn(day), {
      transferAccount: to,
    });

  const operations = habitOperations(today);
  const account = (
    key: AccountKey,
    name: string,
    currency: string,
    opening: number,
    schedulers: DemoScheduler[] = [],
    closed = false,
  ): DemoAccount => ({
    key,
    name,
    currency,
    closed,
    openingBalance: { amount: toMinorUnits(opening), valueDate: openedOn },
    operations: operations.get(key) ?? [],
    schedulers,
  });

  // The raise: the old salary stops a year ago, the new one takes over.
  const raiseMonthsAgo = 12;
  const banks: DemoBank[] = [
    {
      name: 'Northwind Bank',
      closed: false,
      accounts: [
        account('checking', 'Checking', 'EUR', 3_500, [
          schedule(
            'credit',
            'Acme Corp payroll',
            3_400,
            PM.TRANSFER_CREDIT,
            ['Salary'],
            firstOn(27),
            {
              limitDate: firstOn(28, raiseMonthsAgo),
            },
          ),
          schedule(
            'credit',
            'Acme Corp payroll',
            3_650,
            PM.TRANSFER_CREDIT,
            ['Salary'],
            firstOn(27, raiseMonthsAgo - 1),
          ),
          schedule(
            'debit',
            'Maple Street Properties',
            1_250,
            PM.DIRECT_DEBIT,
            ['Housing', 'Rent'],
            firstOn(3),
          ),
          schedule(
            'debit',
            'Fiberlink',
            34.99,
            PM.DIRECT_DEBIT,
            ['Telecom', 'Internet'],
            firstOn(10),
          ),
          schedule(
            'debit',
            'Skyline Mobile',
            19.99,
            PM.DIRECT_DEBIT,
            ['Telecom', 'Mobile phone'],
            firstOn(12),
          ),
          schedule(
            'debit',
            'Netflix',
            15.49,
            PM.CREDIT_CARD,
            ['Subscriptions', 'Streaming'],
            firstOn(18),
          ),
          schedule(
            'debit',
            'Spotify',
            10.99,
            PM.CREDIT_CARD,
            ['Subscriptions', 'Streaming'],
            firstOn(21),
          ),
          schedule(
            'debit',
            'Peak Fitness',
            39.9,
            PM.DIRECT_DEBIT,
            ['Leisure', 'Sports and fitness'],
            firstOn(5),
          ),
          schedule(
            'debit',
            'Income tax',
            1_800,
            PM.DIRECT_DEBIT,
            ['Taxes', 'Income tax'],
            firstIn(9, 15),
            {
              frequencyUnit: 'year',
            },
          ),
          schedule(
            'debit',
            'SafeDrive Insurance',
            640,
            PM.DIRECT_DEBIT,
            ['Insurance', 'Car insurance'],
            firstIn(1, 20),
            {
              frequencyUnit: 'year',
            },
          ),
          transfer('Monthly savings', 300, 'savings', 28),
          transfer('Investment plan', 200, 'investment', 28),
          transfer('Household contribution', 500, 'joint', 26),
          transfer('Credit card repayment', 200, 'card', 25),
        ]),
        account('savings', 'Savings', 'EUR', 12_000, [
          schedule(
            'credit',
            'Northwind Bank interest',
            22,
            PM.TRANSFER_CREDIT,
            ['Investment income', 'Interest'],
            firstOn(1),
            {
              frequencyValue: 3,
            },
          ),
        ]),
      ],
    },
    {
      name: 'Harbor Credit Union',
      closed: false,
      accounts: [
        account('joint', 'Joint Checking', 'EUR', 1_200, [
          schedule(
            'debit',
            'Green Energy Co',
            92.4,
            PM.DIRECT_DEBIT,
            ['Housing', 'Utilities'],
            firstOn(8),
          ),
          schedule(
            'debit',
            'Homeguard Insurance',
            24.5,
            PM.DIRECT_DEBIT,
            ['Insurance', 'Home insurance'],
            firstOn(14),
          ),
          transfer('Vacation savings', 100, 'vacation', 28),
        ]),
        account('vacation', 'Vacation Fund', 'EUR', 400),
      ],
    },
    {
      name: 'Bluebird Online',
      closed: false,
      accounts: [
        account('card', 'Credit Card', 'EUR', 300),
        account('usd', 'USD Account', 'USD', 2_500, [
          schedule(
            'debit',
            'Apple iCloud',
            2.99,
            PM.CREDIT_CARD,
            ['Subscriptions', 'Software and cloud'],
            firstOn(9),
          ),
          schedule(
            'debit',
            'GitHub',
            4,
            PM.CREDIT_CARD,
            ['Subscriptions', 'Software and cloud'],
            firstOn(16),
          ),
        ]),
      ],
    },
    {
      name: 'Summit Brokerage',
      closed: false,
      accounts: [
        account('investment', 'Investment Account', 'EUR', 5_000, [
          schedule(
            'credit',
            'Global Index Fund dividend',
            95,
            PM.TRANSFER_CREDIT,
            ['Investment income', 'Dividends'],
            firstOn(15),
            {
              frequencyValue: 3,
            },
          ),
        ]),
      ],
    },
    {
      name: 'Pinewood Bank',
      closed: true,
      accounts: [account('old', 'Old Checking', 'EUR', 1_500, [], true)],
    },
  ];

  const report = (
    title: string,
    measure: ReportMeasure,
    display: ReportDisplay,
    range: ReportRange,
    options: Partial<Omit<DemoReport, 'title' | 'measure' | 'display' | 'range'>> = {},
  ): DemoReport => ({
    title,
    measure,
    display,
    period: null,
    breakdownBy: null,
    breakdownLimit: null,
    range,
    dateFrom: null,
    homepage: false,
    accounts: [],
    categories: [],
    tags: [],
    ...options,
  });
  const reports: DemoReport[] = [
    report('Holidays', 'expense', 'periodic', 'all_time', {
      period: 'year',
      tags: [HOLIDAYS_TAG],
      homepage: true,
    }),
    report('Monthly savings', 'net', 'periodic', 'last_12_months', {
      period: 'month',
      homepage: true,
    }),
    report('Where my money goes', 'expense', 'breakdown', 'last_12_months', {
      breakdownBy: 'parent_category',
      breakdownLimit: REPORT_BREAKDOWN_LIMIT.DEFAULT,
    }),
    report('Rent since I moved in', 'expense', 'cumulative', 'custom', {
      period: 'month',
      dateFrom: daysBefore(today, 365),
      categories: [['Housing', 'Rent']],
    }),
    report('Kitchen renovation', 'expense', 'total', 'all_time', { tags: [KITCHEN_TAG] }),
    report('Salary', 'income', 'periodic', 'last_12_months', {
      period: 'month',
      categories: [['Salary']],
    }),
  ];

  return { banks, reports };
}
