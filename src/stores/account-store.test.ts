import { describe, expect, it } from 'vitest';
import {
  DomainError,
  DuplicateIdError,
  UnknownAccountInBatchError,
} from '../domain/errors.js';
import { toCents, zeroCents } from '../domain/money.js';
import type { Account, AccountId } from '../domain/types.js';
import { InMemoryAccountStore } from './account-store.js';

const aid = (s: string): AccountId => s as AccountId;

const seed = (): InMemoryAccountStore => {
  const store = new InMemoryAccountStore();
  store.create({ id: aid('a1'), name: 'A1', direction: 'debit', balance: toCents(1) });
  store.create({ id: aid('a2'), name: 'A2', direction: 'credit', balance: toCents(2) });
  store.create({ id: aid('a3'), name: 'A3', direction: 'debit', balance: toCents(3) });
  return store;
};

const snapshot = (s: InMemoryAccountStore, ids: AccountId[]): Map<AccountId, Account> =>
  new Map(
    ids.map((id) => {
      const a = s.get(id);
      if (a === undefined) {
        throw new Error(`test setup: ${id} should exist`);
      }
      return [id, structuredClone(a)];
    }),
  );

describe('InMemoryAccountStore.create', () => {
  it('returns the stored account with all fields populated', () => {
    const store = new InMemoryAccountStore();
    const created = store.create({
      id: aid('a1'),
      name: 'Cash',
      direction: 'debit',
      balance: toCents(10),
    });
    expect(created).toEqual({
      id: 'a1',
      name: 'Cash',
      direction: 'debit',
      balance: 1000,
    });
    expect(store.get(aid('a1'))).toEqual(created);
  });

  it('round-trips name: undefined verbatim (no coercion to null)', () => {
    const store = new InMemoryAccountStore();
    const created = store.create({
      id: aid('a1'),
      name: undefined,
      direction: 'credit',
      balance: zeroCents,
    });
    expect(created.name).toBeUndefined();
    expect(store.get(aid('a1'))?.name).toBeUndefined();
  });

  it('accepts balance: zeroCents and stores exactly 0 (not -0)', () => {
    const store = new InMemoryAccountStore();
    const created = store.create({
      id: aid('a1'),
      name: 'zero',
      direction: 'debit',
      balance: zeroCents,
    });
    expect(Object.is(created.balance, 0)).toBe(true);
  });

  it('supports both debit and credit direction', () => {
    const store = new InMemoryAccountStore();
    store.create({ id: aid('a1'), name: 'd', direction: 'debit', balance: zeroCents });
    store.create({ id: aid('a2'), name: 'c', direction: 'credit', balance: zeroCents });
    expect(store.get(aid('a1'))?.direction).toBe('debit');
    expect(store.get(aid('a2'))?.direction).toBe('credit');
  });

  it('throws DuplicateIdError on duplicate id and leaves the original intact', () => {
    const store = new InMemoryAccountStore();
    const first = store.create({
      id: aid('a1'),
      name: 'first',
      direction: 'debit',
      balance: toCents(5),
    });
    let caught: unknown;
    try {
      store.create({
        id: aid('a1'),
        name: 'second',
        direction: 'credit',
        balance: toCents(99),
      });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(DuplicateIdError);
    const err = caught as DuplicateIdError;
    expect(err.resource).toBe('account');
    expect(err.id).toBe('a1');
    expect(err.code).toBe('DUPLICATE_ID');
    expect(store.get(aid('a1'))).toEqual(first);
  });
});

describe('InMemoryAccountStore.get / has', () => {
  it('returns undefined / false for a missing id', () => {
    const store = new InMemoryAccountStore();
    expect(store.get(aid('nope'))).toBeUndefined();
    expect(store.has(aid('nope'))).toBe(false);
  });

  it('returns the stored value / true for a present id', () => {
    const store = new InMemoryAccountStore();
    const created = store.create({
      id: aid('a1'),
      name: 'x',
      direction: 'debit',
      balance: zeroCents,
    });
    expect(store.has(aid('a1'))).toBe(true);
    expect(store.get(aid('a1'))).toBe(created);
  });
});

describe('InMemoryAccountStore.applyBatch', () => {
  it('updates a single account; untouched accounts are unchanged', () => {
    const store = seed();
    const before = snapshot(store, [aid('a1'), aid('a2'), aid('a3')]);
    const updates = new Map<AccountId, Account>([
      [aid('a1'), { id: aid('a1'), name: 'A1', direction: 'debit', balance: toCents(50) }],
    ]);
    store.applyBatch(updates);
    expect(store.get(aid('a1'))?.balance).toBe(5000);
    expect(store.get(aid('a2'))).toEqual(before.get(aid('a2')));
    expect(store.get(aid('a3'))).toEqual(before.get(aid('a3')));
  });

  it('updates multiple accounts in one call', () => {
    const store = seed();
    const before = snapshot(store, [aid('a3')]);
    const updates = new Map<AccountId, Account>([
      [aid('a1'), { id: aid('a1'), name: 'A1', direction: 'debit', balance: toCents(11) }],
      [aid('a2'), { id: aid('a2'), name: 'A2', direction: 'credit', balance: toCents(22) }],
    ]);
    store.applyBatch(updates);
    expect(store.get(aid('a1'))?.balance).toBe(1100);
    expect(store.get(aid('a2'))?.balance).toBe(2200);
    expect(store.get(aid('a3'))).toEqual(before.get(aid('a3')));
  });

  it('accepts an empty map as a no-op', () => {
    const store = seed();
    const before = snapshot(store, [aid('a1'), aid('a2'), aid('a3')]);
    store.applyBatch(new Map());
    expect(store.get(aid('a1'))).toEqual(before.get(aid('a1')));
    expect(store.get(aid('a2'))).toEqual(before.get(aid('a2')));
    expect(store.get(aid('a3'))).toEqual(before.get(aid('a3')));
  });

  it('throws UnknownAccountInBatchError on any unknown id, with NO partial mutation', () => {
    const store = seed();
    const before = snapshot(store, [aid('a1'), aid('a2'), aid('a3')]);
    const updates = new Map<AccountId, Account>([
      [aid('a1'), { id: aid('a1'), name: 'A1', direction: 'debit', balance: toCents(999) }],
      [
        aid('ghost'),
        { id: aid('ghost'), name: 'ghost', direction: 'debit', balance: zeroCents },
      ],
    ]);
    let caught: unknown;
    try {
      store.applyBatch(updates);
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(UnknownAccountInBatchError);
    const err = caught as UnknownAccountInBatchError;
    expect(err.accountId).toBe('ghost');
    expect(err.code).toBe('UNKNOWN_ACCOUNT_IN_BATCH');
    expect(store.get(aid('a1'))).toEqual(before.get(aid('a1')));
    expect(store.get(aid('a2'))).toEqual(before.get(aid('a2')));
    expect(store.get(aid('a3'))).toEqual(before.get(aid('a3')));
    expect(store.has(aid('ghost'))).toBe(false);
  });

  it('still throws when the unknown id appears last in the iteration order', () => {
    const store = seed();
    const before = snapshot(store, [aid('a1'), aid('a2'), aid('a3')]);
    const updates = new Map<AccountId, Account>([
      [aid('a2'), { id: aid('a2'), name: 'A2', direction: 'credit', balance: toCents(50) }],
      [
        aid('ghost'),
        { id: aid('ghost'), name: 'g', direction: 'debit', balance: zeroCents },
      ],
    ]);
    expect(() => store.applyBatch(updates)).toThrow(UnknownAccountInBatchError);
    expect(store.get(aid('a2'))).toEqual(before.get(aid('a2')));
  });

  it('throws on unknown id even when the store is empty', () => {
    const store = new InMemoryAccountStore();
    const updates = new Map<AccountId, Account>([
      [aid('a1'), { id: aid('a1'), name: 'a', direction: 'debit', balance: zeroCents }],
    ]);
    expect(() => store.applyBatch(updates)).toThrow(UnknownAccountInBatchError);
    expect(store.has(aid('a1'))).toBe(false);
  });

  it('preserves the identity of the value passed in (no defensive clone)', () => {
    const store = seed();
    const updated: Account = {
      id: aid('a1'),
      name: 'A1',
      direction: 'debit',
      balance: toCents(77),
    };
    store.applyBatch(new Map([[aid('a1'), updated]]));
    expect(store.get(aid('a1'))).toBe(updated);
  });

  it('lets a subsequent batch overwrite a previous batch', () => {
    const store = seed();
    const v1: Account = {
      id: aid('a1'),
      name: 'A1',
      direction: 'debit',
      balance: toCents(5),
    };
    const v2: Account = {
      id: aid('a1'),
      name: 'A1',
      direction: 'debit',
      balance: toCents(6),
    };
    store.applyBatch(new Map([[aid('a1'), v1]]));
    store.applyBatch(new Map([[aid('a1'), v2]]));
    expect(store.get(aid('a1'))).toBe(v2);
  });

  it('UnknownAccountInBatchError is a DomainError so the global handler can map it', () => {
    const store = new InMemoryAccountStore();
    try {
      store.applyBatch(
        new Map([
          [aid('x'), { id: aid('x'), name: 'x', direction: 'debit', balance: zeroCents }],
        ]),
      );
      throw new Error('expected applyBatch to throw');
    } catch (e) {
      expect(e).toBeInstanceOf(DomainError);
      expect(e).toBeInstanceOf(UnknownAccountInBatchError);
    }
  });
});
