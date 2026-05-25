import { addCents, subCents, zeroCents, type Cents } from './money.js';
import type { Account, Direction, Entry } from './types.js';

// Pure ledger math. No I/O, no error throws — every function here returns a
// new value or a boolean, leaving all invariant enforcement to the service.
//
// `applyEntryToAccount` takes `(direction, amount)` rather than the full
// `Entry` because the function uses only those two fields. Passing an Entry
// would force tests and future call sites to fabricate `id`/`accountId`
// fields the helper has no business knowing about.

export function applyEntryToAccount(
  account: Account,
  entryDirection: Direction,
  amount: Cents,
): Account {
  const nextBalance =
    account.direction === entryDirection
      ? addCents(account.balance, amount)
      : subCents(account.balance, amount);
  return {
    id: account.id,
    name: account.name,
    direction: account.direction,
    balance: nextBalance,
  };
}

export interface DirectionSums {
  readonly debit: Cents;
  readonly credit: Cents;
}

export function sumByDirection(entries: ReadonlyArray<Entry>): DirectionSums {
  let debit: Cents = zeroCents;
  let credit: Cents = zeroCents;
  for (const e of entries) {
    if (e.direction === 'debit') {
      debit = addCents(debit, e.amount);
    } else {
      credit = addCents(credit, e.amount);
    }
  }
  return { debit, credit };
}

export function isTransactionBalanced(entries: ReadonlyArray<Entry>): boolean {
  if (entries.length === 0) return false;
  const { debit, credit } = sumByDirection(entries);
  return (debit as number) === (credit as number);
}
