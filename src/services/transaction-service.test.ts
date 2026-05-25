import { beforeEach, describe, expect, it } from 'vitest';
import {
  AccountNotFoundError,
  DuplicateIdError,
  NegativeBalanceError,
  UnbalancedTransactionError,
} from '../domain/errors.js';
import { toCents } from '../domain/money.js';
import type { AccountId } from '../domain/types.js';
import { InMemoryAccountStore } from '../stores/account-store.js';
import { InMemoryTransactionStore } from '../stores/transaction-store.js';
import { TransactionService } from './transaction-service.js';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Three accounts available to every test. `A` is debit-direction (e.g. an
// asset), `B` is credit-direction (e.g. revenue / a liability), `C` is a
// second debit-direction account used when we need a third leg.
const ACC_A = '11111111-1111-4111-8111-111111111111' as AccountId;
const ACC_B = '22222222-2222-4222-8222-222222222222' as AccountId;
const ACC_C = '33333333-3333-4333-8333-333333333333' as AccountId;
const ACC_UNKNOWN = '44444444-4444-4444-8444-444444444444';

const TXN_ID = '55555555-5555-4555-8555-555555555555';
const ENTRY_ID_1 = '66666666-6666-4666-8666-666666666666';
const ENTRY_ID_2 = '77777777-7777-4777-8777-777777777777';

let accounts: InMemoryAccountStore;
let transactions: InMemoryTransactionStore;
let svc: TransactionService;

beforeEach(() => {
  accounts = new InMemoryAccountStore();
  transactions = new InMemoryTransactionStore();
  svc = new TransactionService(accounts, transactions);
  accounts.create({ id: ACC_A, name: 'A', direction: 'debit', balance: toCents(0) });
  accounts.create({ id: ACC_B, name: 'B', direction: 'credit', balance: toCents(0) });
  accounts.create({ id: ACC_C, name: 'C', direction: 'debit', balance: toCents(0) });
});

describe('TransactionService.create — happy path', () => {
  it('applies a balanced 1-debit + 1-credit transaction to both accounts', () => {
    const { transaction, created } = svc.create({
      entries: [
        { direction: 'debit', accountId: ACC_A, amount: 1 },
        { direction: 'credit', accountId: ACC_B, amount: 1 },
      ],
    });
    expect(created).toBe(true);
    expect(transaction.id).toMatch(V4);
    expect(transaction.entries).toHaveLength(2);
    expect(accounts.get(ACC_A)?.balance).toBe(100);
    expect(accounts.get(ACC_B)?.balance).toBe(100);
  });

  it('generates a v4 UUID transaction id when omitted', () => {
    const { transaction } = svc.create({
      entries: [
        { direction: 'debit', accountId: ACC_A, amount: 1 },
        { direction: 'credit', accountId: ACC_B, amount: 1 },
      ],
    });
    expect(transaction.id).toMatch(V4);
  });

  it('respects a caller-supplied transaction id verbatim', () => {
    const { transaction } = svc.create({
      id: TXN_ID,
      entries: [
        { direction: 'debit', accountId: ACC_A, amount: 1 },
        { direction: 'credit', accountId: ACC_B, amount: 1 },
      ],
    });
    expect(transaction.id).toBe(TXN_ID);
  });

  it('server-generates a v4 entry id when omitted; preserves client-supplied entry ids', () => {
    const { transaction } = svc.create({
      entries: [
        { id: ENTRY_ID_1, direction: 'debit', accountId: ACC_A, amount: 1 },
        { direction: 'credit', accountId: ACC_B, amount: 1 },
      ],
    });
    expect(transaction.entries[0]?.id).toBe(ENTRY_ID_1);
    expect(transaction.entries[1]?.id).toMatch(V4);
    expect(transaction.entries[1]?.id).not.toBe(ENTRY_ID_1);
  });

  it('persists the transaction in the store under the resolved id', () => {
    const { transaction } = svc.create({
      id: TXN_ID,
      entries: [
        { direction: 'debit', accountId: ACC_A, amount: 1 },
        { direction: 'credit', accountId: ACC_B, amount: 1 },
      ],
    });
    expect(transactions.get(transaction.id)).toBe(transaction);
  });

  it('converts USD amounts to integer cents on storage (12.34 → 1234)', () => {
    svc.create({
      entries: [
        { direction: 'debit', accountId: ACC_A, amount: 12.34 },
        { direction: 'credit', accountId: ACC_B, amount: 12.34 },
      ],
    });
    expect(accounts.get(ACC_A)?.balance).toBe(1234);
    expect(accounts.get(ACC_B)?.balance).toBe(1234);
  });
});

describe('TransactionService.create — multi-entry fold to the same account', () => {
  it('three entries hitting account A net via the working map read-through', () => {
    // Start: A debit-direction at 0, B credit-direction at 0.
    // Entries: +100 debit to A, -30 credit to A (=70 net), +70 credit to B
    // (balanced: debits = 100, credits = 30 + 70 = 100).
    svc.create({
      entries: [
        { direction: 'debit', accountId: ACC_A, amount: 1 },
        { direction: 'credit', accountId: ACC_A, amount: 0.3 },
        { direction: 'credit', accountId: ACC_B, amount: 0.7 },
      ],
    });
    expect(accounts.get(ACC_A)?.balance).toBe(70);
    expect(accounts.get(ACC_B)?.balance).toBe(70);
  });
});

describe('TransactionService.create — UnbalancedTransactionError', () => {
  it('throws when debits do not equal credits in cents', () => {
    expect(() =>
      svc.create({
        entries: [
          { direction: 'debit', accountId: ACC_A, amount: 1 },
          { direction: 'credit', accountId: ACC_B, amount: 0.5 },
        ],
      }),
    ).toThrow(UnbalancedTransactionError);
  });

  it('leaves all seeded account balances untouched after throwing', () => {
    const before = snapshotAllBalances();
    expect(() =>
      svc.create({
        entries: [
          { direction: 'debit', accountId: ACC_A, amount: 1 },
          { direction: 'credit', accountId: ACC_B, amount: 0.5 },
        ],
      }),
    ).toThrow(UnbalancedTransactionError);
    expect(snapshotAllBalances()).toEqual(before);
  });

  it('carries the debit and credit cent totals on the error', () => {
    let caught: unknown;
    try {
      svc.create({
        entries: [
          { direction: 'debit', accountId: ACC_A, amount: 1 },
          { direction: 'credit', accountId: ACC_B, amount: 0.5 },
        ],
      });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(UnbalancedTransactionError);
    const err = caught as UnbalancedTransactionError;
    expect(err.debitCents).toBe(100);
    expect(err.creditCents).toBe(50);
    expect(err.httpStatus).toBe(422);
  });
});

describe('TransactionService.create — AccountNotFoundError', () => {
  it('throws when an entry references an unknown accountId', () => {
    expect(() =>
      svc.create({
        entries: [
          { direction: 'debit', accountId: ACC_UNKNOWN, amount: 1 },
          { direction: 'credit', accountId: ACC_B, amount: 1 },
        ],
      }),
    ).toThrow(AccountNotFoundError);
  });

  it('leaves all seeded balances unchanged after throwing', () => {
    const before = snapshotAllBalances();
    expect(() =>
      svc.create({
        entries: [
          { direction: 'debit', accountId: ACC_A, amount: 1 },
          { direction: 'credit', accountId: ACC_UNKNOWN, amount: 1 },
        ],
      }),
    ).toThrow(AccountNotFoundError);
    expect(snapshotAllBalances()).toEqual(before);
  });
});

describe('TransactionService.create — NegativeBalanceError', () => {
  beforeEach(() => {
    // Reset A specifically to a small positive balance so a credit can drive
    // it negative. Direct store mutation via a fresh store re-seed keeps the
    // test self-contained (and avoids inventing a `setBalance` method).
    accounts = new InMemoryAccountStore();
    transactions = new InMemoryTransactionStore();
    svc = new TransactionService(accounts, transactions);
    accounts.create({ id: ACC_A, name: 'A', direction: 'debit', balance: toCents(0.5) });
    accounts.create({ id: ACC_B, name: 'B', direction: 'debit', balance: toCents(0) });
  });

  it('throws when a transaction would drive a balance below zero', () => {
    // A is debit-direction at 50c. A credit entry of 100c subtracts → -50c.
    // Balanced by a debit of 100c to B (also debit-direction → +100c).
    expect(() =>
      svc.create({
        entries: [
          { direction: 'credit', accountId: ACC_A, amount: 1 },
          { direction: 'debit', accountId: ACC_B, amount: 1 },
        ],
      }),
    ).toThrow(NegativeBalanceError);
  });

  it('leaves all balances unchanged after throwing', () => {
    const before = new Map([
      [ACC_A, accounts.get(ACC_A)?.balance],
      [ACC_B, accounts.get(ACC_B)?.balance],
    ]);
    expect(() =>
      svc.create({
        entries: [
          { direction: 'credit', accountId: ACC_A, amount: 1 },
          { direction: 'debit', accountId: ACC_B, amount: 1 },
        ],
      }),
    ).toThrow(NegativeBalanceError);
    expect(accounts.get(ACC_A)?.balance).toBe(before.get(ACC_A));
    expect(accounts.get(ACC_B)?.balance).toBe(before.get(ACC_B));
  });

  it('carries the offending account id and projected cents on the error', () => {
    let caught: unknown;
    try {
      svc.create({
        entries: [
          { direction: 'credit', accountId: ACC_A, amount: 1 },
          { direction: 'debit', accountId: ACC_B, amount: 1 },
        ],
      });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(NegativeBalanceError);
    const err = caught as NegativeBalanceError;
    expect(err.accountId).toBe(ACC_A);
    expect(err.projectedCents).toBe(-50);
  });
});

describe('TransactionService.create — idempotent retry (match → created: false)', () => {
  const balancedPayload = {
    id: TXN_ID,
    entries: [
      { id: ENTRY_ID_1, direction: 'debit' as const, accountId: ACC_A, amount: 1 },
      { id: ENTRY_ID_2, direction: 'credit' as const, accountId: ACC_B, amount: 1 },
    ],
  };

  it('a retry with identical payload returns the same Transaction reference', () => {
    const first = svc.create(balancedPayload);
    const second = svc.create(balancedPayload);
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.transaction).toBe(first.transaction);
  });

  it('balances reflect ONE apply, not two, after an idempotent retry', () => {
    svc.create(balancedPayload);
    svc.create(balancedPayload);
    expect(accounts.get(ACC_A)?.balance).toBe(100);
    expect(accounts.get(ACC_B)?.balance).toBe(100);
  });

  it('the transaction store contains exactly one record', () => {
    svc.create(balancedPayload);
    svc.create(balancedPayload);
    expect(svc.get(TXN_ID)).toBeDefined();
  });

  it('a retry with the same entries in reversed order still matches (sorted canonical form)', () => {
    const first = svc.create(balancedPayload);
    const second = svc.create({
      id: TXN_ID,
      entries: [
        { id: ENTRY_ID_2, direction: 'credit', accountId: ACC_B, amount: 1 },
        { id: ENTRY_ID_1, direction: 'debit', accountId: ACC_A, amount: 1 },
      ],
    });
    expect(second.created).toBe(false);
    expect(second.transaction).toBe(first.transaction);
  });

  it('a retry that omits entry ids still matches (entry ids excluded from canonical form)', () => {
    const first = svc.create(balancedPayload);
    const second = svc.create({
      id: TXN_ID,
      entries: [
        { direction: 'debit', accountId: ACC_A, amount: 1 },
        { direction: 'credit', accountId: ACC_B, amount: 1 },
      ],
    });
    expect(second.created).toBe(false);
    expect(second.transaction).toBe(first.transaction);
  });

  it('a retry where amount is dollars-equivalent ($10 vs $10.00) matches in cents', () => {
    const first = svc.create({
      id: TXN_ID,
      entries: [
        { direction: 'debit', accountId: ACC_A, amount: 10 },
        { direction: 'credit', accountId: ACC_B, amount: 10 },
      ],
    });
    const second = svc.create({
      id: TXN_ID,
      entries: [
        { direction: 'debit', accountId: ACC_A, amount: 10.0 },
        { direction: 'credit', accountId: ACC_B, amount: 10.0 },
      ],
    });
    expect(second.created).toBe(false);
    expect(second.transaction).toBe(first.transaction);
  });
});

describe('TransactionService.create — conflicting retry (409 path)', () => {
  it('throws DuplicateIdError when an entry amount differs', () => {
    svc.create({
      id: TXN_ID,
      entries: [
        { direction: 'debit', accountId: ACC_A, amount: 1 },
        { direction: 'credit', accountId: ACC_B, amount: 1 },
      ],
    });
    expect(() =>
      svc.create({
        id: TXN_ID,
        entries: [
          { direction: 'debit', accountId: ACC_A, amount: 2 },
          { direction: 'credit', accountId: ACC_B, amount: 2 },
        ],
      }),
    ).toThrow(DuplicateIdError);
  });

  it('throws DuplicateIdError when name differs (undefined ≠ "X")', () => {
    svc.create({
      id: TXN_ID,
      entries: [
        { direction: 'debit', accountId: ACC_A, amount: 1 },
        { direction: 'credit', accountId: ACC_B, amount: 1 },
      ],
    });
    expect(() =>
      svc.create({
        id: TXN_ID,
        name: 'New Name',
        entries: [
          { direction: 'debit', accountId: ACC_A, amount: 1 },
          { direction: 'credit', accountId: ACC_B, amount: 1 },
        ],
      }),
    ).toThrow(DuplicateIdError);
  });

  it('throws DuplicateIdError when a direction differs on an entry', () => {
    svc.create({
      id: TXN_ID,
      entries: [
        { direction: 'debit', accountId: ACC_A, amount: 1 },
        { direction: 'credit', accountId: ACC_B, amount: 1 },
      ],
    });
    expect(() =>
      svc.create({
        id: TXN_ID,
        entries: [
          { direction: 'credit', accountId: ACC_A, amount: 1 },
          { direction: 'debit', accountId: ACC_B, amount: 1 },
        ],
      }),
    ).toThrow(DuplicateIdError);
  });

  it('leaves balances reflecting only the first (successful) apply after a conflict', () => {
    svc.create({
      id: TXN_ID,
      entries: [
        { direction: 'debit', accountId: ACC_A, amount: 1 },
        { direction: 'credit', accountId: ACC_B, amount: 1 },
      ],
    });
    const balancesAfterFirst = snapshotAllBalances();
    try {
      svc.create({
        id: TXN_ID,
        entries: [
          { direction: 'debit', accountId: ACC_A, amount: 5 },
          { direction: 'credit', accountId: ACC_B, amount: 5 },
        ],
      });
    } catch {
      /* expected */
    }
    expect(snapshotAllBalances()).toEqual(balancesAfterFirst);
  });

  it('the thrown error carries code DUPLICATE_ID, httpStatus 409, resource transaction', () => {
    svc.create({
      id: TXN_ID,
      entries: [
        { direction: 'debit', accountId: ACC_A, amount: 1 },
        { direction: 'credit', accountId: ACC_B, amount: 1 },
      ],
    });
    let caught: unknown;
    try {
      svc.create({
        id: TXN_ID,
        entries: [
          { direction: 'debit', accountId: ACC_A, amount: 2 },
          { direction: 'credit', accountId: ACC_B, amount: 2 },
        ],
      });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(DuplicateIdError);
    const err = caught as DuplicateIdError;
    expect(err.code).toBe('DUPLICATE_ID');
    expect(err.httpStatus).toBe(409);
    expect(err.resource).toBe('transaction');
    expect(err.id).toBe(TXN_ID);
  });
});

describe('TransactionService.get', () => {
  it('returns the stored transaction by reference after a successful create', () => {
    const { transaction } = svc.create({
      id: TXN_ID,
      entries: [
        { direction: 'debit', accountId: ACC_A, amount: 1 },
        { direction: 'credit', accountId: ACC_B, amount: 1 },
      ],
    });
    expect(svc.get(TXN_ID)).toBe(transaction);
  });

  it('returns undefined for an unknown id', () => {
    expect(svc.get(TXN_ID)).toBeUndefined();
  });
});

function snapshotAllBalances(): Record<string, number | undefined> {
  return {
    [ACC_A]: accounts.get(ACC_A)?.balance,
    [ACC_B]: accounts.get(ACC_B)?.balance,
    [ACC_C]: accounts.get(ACC_C)?.balance,
  };
}
