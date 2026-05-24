import type { Cents } from './money.js';

export type Direction = 'debit' | 'credit';

export type AccountId = string & { readonly __brand: 'AccountId' };
export type TransactionId = string & { readonly __brand: 'TransactionId' };
export type EntryId = string & { readonly __brand: 'EntryId' };

export interface Account {
  readonly id: AccountId;
  readonly name: string | undefined;
  readonly direction: Direction;
  readonly balance: Cents;
}

export interface Entry {
  readonly id: EntryId;
  readonly direction: Direction;
  readonly accountId: AccountId;
  readonly amount: Cents;
}

export interface Transaction {
  readonly id: TransactionId;
  readonly name: string | undefined;
  readonly entries: ReadonlyArray<Entry>;
}
