// The fixed demo dataset a worktree's database gets (see demo.ts): plain data,
// free of any DB dependency so it unit-tests without Postgres. Amounts never
// change; dates are relative to `today`, so the dashboard and reports always
// show recent activity.
import { PAYMENT_METHOD_ID, type EntryType } from '@bagheera/reference-data';
import { toMinorUnits, type MinorUnits } from '../../common/money.js';

/** A seeded category, by its English name: `['Food', 'Groceries']` or `['Salary']`. */
export type CategoryPath = readonly [string] | readonly [string, string];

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
}

export interface DemoScheduler extends DemoEntry {
  /** Key of another account in the plan, for a transfer between two of them. */
  transferAccount: string | null;
  frequencyUnit: 'month';
  frequencyValue: number;
}

export interface DemoAccount {
  /** Unique within the plan, so schedulers can name a transfer target. */
  key: string;
  name: string;
  currency: string;
  openingBalance: { amount: MinorUnits; valueDate: string };
  operations: DemoOperation[];
  schedulers: DemoScheduler[];
}

export interface DemoBank {
  name: string;
  accounts: DemoAccount[];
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

// How far back the history goes: the opening balances, then the schedulers'
// first occurrences (the app generates the rest up to today at sign-in).
const HISTORY_MONTHS = 4;

// Operations within this many days of today are left unreconciled, as a
// member who has not checked the latest statement yet would have them.
const UNRECONCILED_DAYS = 10;

const card = (
  daysAgo: number,
  thirdParty: string,
  amount: number,
  category: CategoryPath,
): [number, string, number, CategoryPath | null, string] => [
  daysAgo,
  thirdParty,
  amount,
  category,
  PAYMENT_METHOD_ID.CREDIT_CARD,
];

// [days ago, third party, amount, category, payment method]: debits on the current account.
const CURRENT_ACCOUNT_DEBITS = [
  card(2, 'Carrefour Market', 64.37, ['Food', 'Groceries']),
  card(3, 'Boulangerie du Port', 7.9, ['Food', 'Bakery']),
  card(5, 'Total Energies', 58.12, ['Transport', 'Fuel']),
  card(8, 'Pharmacie Centrale', 18.45, ['Health', 'Pharmacy']),
  card(12, 'Le Petit Bistrot', 42.5, ['Food', 'Restaurants']),
  card(15, 'Carrefour Market', 87.04, ['Food', 'Groceries']),
  card(19, 'Fnac', 34.99, ['Leisure', 'Hobbies']),
  card(23, 'SNCF', 76, ['Transport', 'Public transport']),
  card(27, 'Biocoop', 45.8, ['Food', 'Groceries']),
  card(33, 'Decathlon', 59.99, ['Leisure', 'Sports and fitness']),
  card(38, 'Carrefour Market', 72.15, ['Food', 'Groceries']),
  card(44, 'Cinéma Pathé', 23, ['Leisure', 'Culture and shows']),
  card(51, 'Total Energies', 61.3, ['Transport', 'Fuel']),
  card(58, 'Carrefour Market', 93.42, ['Food', 'Groceries']),
  card(66, 'Pizzeria Napoli', 31.5, ['Food', 'Restaurants']),
  card(74, 'Optique Lafayette', 129, ['Health', 'Optician']),
  card(82, 'Carrefour Market', 68.9, ['Food', 'Groceries']),
  card(95, 'Ikea', 214.6, ['Housing', 'Furniture and appliances']),
  [9, 'Retrait DAB', 60, null, PAYMENT_METHOD_ID.CASH_WITHDRAWAL],
  [61, 'Dr Martin', 30, ['Health', 'Doctor'], PAYMENT_METHOD_ID.CHECK_DEBIT],
] as const;

/** The demo banks, accounts, operations and schedulers, dated relative to `today` (ISO date). */
export function demoPlan(today: string): DemoBank[] {
  const openedOn = dayOfMonthBefore(today, HISTORY_MONTHS, 1);
  const monthly = (
    type: EntryType,
    day: number,
    thirdParty: string,
    amount: number,
    paymentMethodId: string,
    category: CategoryPath | null,
    transferAccount: string | null = null,
  ): DemoScheduler => ({
    type,
    amount: toMinorUnits(amount),
    paymentMethodId,
    thirdParty,
    category,
    valueDate: dayOfMonthBefore(today, HISTORY_MONTHS - 1, day),
    transferAccount,
    frequencyUnit: 'month',
    frequencyValue: 1,
  });
  const operation = (
    type: EntryType,
    daysAgo: number,
    thirdParty: string,
    amount: number,
    category: CategoryPath | null,
    paymentMethodId: string,
  ): DemoOperation => ({
    type,
    amount: toMinorUnits(amount),
    paymentMethodId,
    thirdParty,
    category,
    valueDate: daysBefore(today, daysAgo),
    reconciled: daysAgo > UNRECONCILED_DAYS,
  });
  const opening = (amount: number) => ({ amount: toMinorUnits(amount), valueDate: openedOn });

  return [
    {
      name: 'Banque Démo',
      accounts: [
        {
          key: 'current',
          name: 'Compte courant',
          currency: 'EUR',
          openingBalance: opening(1_850),
          operations: [
            ...CURRENT_ACCOUNT_DEBITS.map(([daysAgo, thirdParty, amount, category, method]) =>
              operation('debit', daysAgo, thirdParty, amount, category, method),
            ),
            operation(
              'credit',
              47,
              'Remboursement CPAM',
              23.4,
              ['Refunds', 'Health reimbursement'],
              PAYMENT_METHOD_ID.TRANSFER_CREDIT,
            ),
            operation(
              'credit',
              6,
              'Vente Leboncoin',
              45,
              ['Resale'],
              PAYMENT_METHOD_ID.CHECK_CREDIT,
            ),
          ],
          schedulers: [
            monthly('credit', 28, 'Salaire ACME', 2_850, PAYMENT_METHOD_ID.TRANSFER_CREDIT, [
              'Salary',
            ]),
            monthly('debit', 5, 'Loyer', 950, PAYMENT_METHOD_ID.DIRECT_DEBIT, ['Housing', 'Rent']),
            monthly('debit', 10, 'Box Internet', 29.99, PAYMENT_METHOD_ID.DIRECT_DEBIT, [
              'Telecom',
              'Internet',
            ]),
            monthly('debit', 15, 'Forfait mobile', 12.99, PAYMENT_METHOD_ID.DIRECT_DEBIT, [
              'Telecom',
              'Mobile phone',
            ]),
            monthly('debit', 18, 'Netflix', 13.49, PAYMENT_METHOD_ID.CREDIT_CARD, [
              'Subscriptions',
              'Streaming',
            ]),
            monthly(
              'debit',
              2,
              'Épargne mensuelle',
              200,
              PAYMENT_METHOD_ID.TRANSFER_DEBIT,
              null,
              'savings',
            ),
          ],
        },
        {
          key: 'savings',
          name: 'Livret A',
          currency: 'EUR',
          openingBalance: opening(8_000),
          operations: [],
          schedulers: [],
        },
      ],
    },
    {
      name: 'Banque en ligne Démo',
      accounts: [
        {
          key: 'joint',
          name: 'Compte joint',
          currency: 'EUR',
          openingBalance: opening(600),
          operations: [
            operation(
              'debit',
              4,
              'Grand Frais',
              38.6,
              ['Food', 'Markets and greengrocer'],
              PAYMENT_METHOD_ID.CREDIT_CARD,
            ),
            operation(
              'debit',
              20,
              'EDF',
              84.2,
              ['Housing', 'Utilities'],
              PAYMENT_METHOD_ID.DIRECT_DEBIT,
            ),
            operation(
              'debit',
              50,
              'EDF',
              84.2,
              ['Housing', 'Utilities'],
              PAYMENT_METHOD_ID.DIRECT_DEBIT,
            ),
            operation(
              'debit',
              80,
              'EDF',
              84.2,
              ['Housing', 'Utilities'],
              PAYMENT_METHOD_ID.DIRECT_DEBIT,
            ),
          ],
          schedulers: [
            monthly('debit', 8, 'Assurance habitation', 21.5, PAYMENT_METHOD_ID.DIRECT_DEBIT, [
              'Insurance',
              'Home insurance',
            ]),
          ],
        },
        {
          key: 'usd',
          name: 'Compte USD',
          currency: 'USD',
          openingBalance: opening(1_200),
          operations: [
            operation(
              'debit',
              30,
              'Amazon.com',
              89.99,
              ['Leisure', 'Hobbies'],
              PAYMENT_METHOD_ID.CREDIT_CARD,
            ),
          ],
          schedulers: [],
        },
      ],
    },
  ];
}
