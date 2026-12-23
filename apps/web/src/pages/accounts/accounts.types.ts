import type { components } from '../../api/schema';

type Schemas = components['schemas'];

// Derived from the generated API schema; server-only bookkeeping columns are
// left out.
// `logo` is optional: a bank without one is the same as one never given it.
export type Bank = Omit<Schemas['BankDto'], 'memberId' | 'createdAt' | 'updatedAt' | 'logo'> &
  Partial<Pick<Schemas['BankDto'], 'logo'>>;

// `balance`/`reconciledBalance` are only present on the `GET /accounts` list
// response — omitted from fixtures/props elsewhere, hence optional.
export type Account = Omit<Schemas['AccountDto'], 'createdAt' | 'updatedAt'> &
  Partial<Pick<Schemas['AccountWithBalanceDto'], 'balance' | 'reconciledBalance' | 'usage'>>;
