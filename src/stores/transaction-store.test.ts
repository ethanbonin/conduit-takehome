import { describe, expect, it } from 'vitest';
import { DuplicateIdError } from '../domain/errors.js';
import { toCents } from '../domain/money.js';
import type {
  AccountId,
  EntryId,
  Transaction,
  TransactionId,
} from '../domain/types.js';
import { InMemoryTransactionStore } from './transaction-store.js';

const tid = (s: string): TransactionId => s as TransactionId;
const aid = (s: string): AccountId => s as AccountId;
const eid = (s: string): EntryId => s as EntryId;

// `name` is intentionally required (no default value) — JS default params
// fire when an arg is `undefined`, which would silently override the
// `name: undefined` case the round-trip test cares about.
const sampleTx = (id: string, name: string | undefined): Transaction => ({
  id: tid(id),
  name,
  entries: [
    { id: eid(`${id}-e1`), direction: 'debit', accountId: aid('a1'), amount: toCents(1) },
    { id: eid(`${id}-e2`), direction: 'credit', accountId: aid('a2'), amount: toCents(1) },
  ],
});

describe('InMemoryTransactionStore.create', () => {
  it('stores the transaction and returns the same reference', () => {
    const store = new InMemoryTransactionStore();
    const tx = sampleTx('t1', 'tx');
    expect(store.create(tx)).toBe(tx);
    expect(store.get(tid('t1'))).toBe(tx);
  });

  it('round-trips name: undefined verbatim', () => {
    const store = new InMemoryTransactionStore();
    const tx = sampleTx('t1', undefined);
    store.create(tx);
    expect(store.get(tid('t1'))?.name).toBeUndefined();
  });

  it('preserves the entries array by reference', () => {
    const store = new InMemoryTransactionStore();
    const tx = sampleTx('t1', 'tx');
    store.create(tx);
    expect(store.get(tid('t1'))?.entries).toBe(tx.entries);
  });

  it('throws DuplicateIdError on duplicate id and leaves the original intact', () => {
    const store = new InMemoryTransactionStore();
    const first = sampleTx('t1', 'first');
    store.create(first);
    let caught: unknown;
    try {
      store.create(sampleTx('t1', 'second'));
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(DuplicateIdError);
    const err = caught as DuplicateIdError;
    expect(err.resource).toBe('transaction');
    expect(err.id).toBe('t1');
    expect(err.code).toBe('DUPLICATE_ID');
    expect(store.get(tid('t1'))).toBe(first);
  });
});

describe('InMemoryTransactionStore.get / has', () => {
  it('returns undefined / false for a missing id', () => {
    const store = new InMemoryTransactionStore();
    expect(store.get(tid('nope'))).toBeUndefined();
    expect(store.has(tid('nope'))).toBe(false);
  });

  it('returns the stored value / true for a present id', () => {
    const store = new InMemoryTransactionStore();
    const tx = sampleTx('t1', 'tx');
    store.create(tx);
    expect(store.has(tid('t1'))).toBe(true);
    expect(store.get(tid('t1'))).toBe(tx);
  });
});
