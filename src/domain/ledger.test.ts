import { describe, expect, it } from 'vitest';
import { toCents } from './money.js';
import type { Account, AccountId, Direction, Entry, EntryId } from './types.js';
import { applyEntryToAccount, isTransactionBalanced, sumByDirection } from './ledger.js';

const ACC_A = '11111111-1111-4111-8111-111111111111' as AccountId;
const ACC_B = '22222222-2222-4222-8222-222222222222' as AccountId;

function makeAccount(
  id: AccountId,
  direction: Direction,
  balanceUsd: number,
  name?: string,
): Account {
  return { id, name, direction, balance: toCents(balanceUsd) };
}

function makeEntry(direction: Direction, accountId: AccountId, amountUsd: number): Entry {
  return {
    id: `00000000-0000-4000-8000-${String(Math.floor(Math.random() * 1e12)).padStart(12, '0')}` as EntryId,
    direction,
    accountId,
    amount: toCents(amountUsd),
  };
}

describe('applyEntryToAccount — truth table (spec lines 88-93)', () => {
  it.each<{
    accountDir: Direction;
    entryDir: Direction;
    startBalanceUsd: number;
    amountUsd: number;
    expectedBalanceCents: number;
  }>([
    { accountDir: 'debit', entryDir: 'debit', startBalanceUsd: 0, amountUsd: 1, expectedBalanceCents: 100 },
    { accountDir: 'credit', entryDir: 'credit', startBalanceUsd: 0, amountUsd: 1, expectedBalanceCents: 100 },
    { accountDir: 'debit', entryDir: 'credit', startBalanceUsd: 1, amountUsd: 1, expectedBalanceCents: 0 },
    { accountDir: 'credit', entryDir: 'debit', startBalanceUsd: 1, amountUsd: 1, expectedBalanceCents: 0 },
  ])(
    'account=$accountDir, entry=$entryDir, start=$startBalanceUsd, amount=$amountUsd → balance=$expectedBalanceCents cents',
    ({ accountDir, entryDir, startBalanceUsd, amountUsd, expectedBalanceCents }) => {
      const account = makeAccount(ACC_A, accountDir, startBalanceUsd);
      const next = applyEntryToAccount(account, entryDir, toCents(amountUsd));
      expect(next.balance).toBe(expectedBalanceCents);
    },
  );
});

describe('applyEntryToAccount — immutability', () => {
  it('returns a new Account object (not the same reference)', () => {
    const account = makeAccount(ACC_A, 'debit', 1);
    const next = applyEntryToAccount(account, 'debit', toCents(1));
    expect(next).not.toBe(account);
  });

  it('does not mutate the input account', () => {
    const account = makeAccount(ACC_A, 'debit', 1);
    applyEntryToAccount(account, 'credit', toCents(1));
    expect(account.balance).toBe(100);
  });

  it('preserves id, name, and direction on the returned account', () => {
    const account = makeAccount(ACC_A, 'credit', 5, 'Revenue');
    const next = applyEntryToAccount(account, 'credit', toCents(1));
    expect(next.id).toBe(account.id);
    expect(next.name).toBe('Revenue');
    expect(next.direction).toBe('credit');
  });

  it('normalizes a resulting balance of 0 to +0 (not -0)', () => {
    const account = makeAccount(ACC_A, 'debit', 1);
    const next = applyEntryToAccount(account, 'credit', toCents(1));
    expect(Object.is(next.balance, 0)).toBe(true);
  });
});

describe('sumByDirection', () => {
  it('balanced 2-entry transaction sums to equal debit and credit', () => {
    const entries: Entry[] = [
      makeEntry('debit', ACC_A, 5),
      makeEntry('credit', ACC_B, 5),
    ];
    const { debit, credit } = sumByDirection(entries);
    expect(debit).toBe(500);
    expect(credit).toBe(500);
  });

  it('balanced 4-entry transaction (2 debits + 2 credits) sums correctly', () => {
    const entries: Entry[] = [
      makeEntry('debit', ACC_A, 3),
      makeEntry('debit', ACC_A, 2),
      makeEntry('credit', ACC_B, 1),
      makeEntry('credit', ACC_B, 4),
    ];
    const { debit, credit } = sumByDirection(entries);
    expect(debit).toBe(500);
    expect(credit).toBe(500);
  });

  it('all-debit entries leave credit at 0', () => {
    const entries: Entry[] = [
      makeEntry('debit', ACC_A, 1),
      makeEntry('debit', ACC_A, 2),
    ];
    const { debit, credit } = sumByDirection(entries);
    expect(debit).toBe(300);
    expect(credit).toBe(0);
  });

  it('all-credit entries leave debit at 0', () => {
    const entries: Entry[] = [
      makeEntry('credit', ACC_A, 1),
      makeEntry('credit', ACC_B, 2),
    ];
    const { debit, credit } = sumByDirection(entries);
    expect(debit).toBe(0);
    expect(credit).toBe(300);
  });

  it('empty entries returns both at 0 cents', () => {
    const { debit, credit } = sumByDirection([]);
    expect(debit).toBe(0);
    expect(credit).toBe(0);
  });
});

describe('isTransactionBalanced', () => {
  it('returns true on a balanced 2-entry transaction', () => {
    expect(
      isTransactionBalanced([makeEntry('debit', ACC_A, 5), makeEntry('credit', ACC_B, 5)]),
    ).toBe(true);
  });

  it('returns false when debit !== credit', () => {
    expect(
      isTransactionBalanced([makeEntry('debit', ACC_A, 5), makeEntry('credit', ACC_B, 3)]),
    ).toBe(false);
  });

  it('returns false on a single-entry transaction (debit only)', () => {
    expect(isTransactionBalanced([makeEntry('debit', ACC_A, 5)])).toBe(false);
  });

  it('returns false on empty entries (defensive — see service for HTTP-level rejection)', () => {
    expect(isTransactionBalanced([])).toBe(false);
  });

  // The whole reason `Cents` is a branded integer type. Comparing
  // `0.1 + 0.2` against `0.3` in IEEE-754 floats fails (`!== 0.3`). Comparing
  // `toCents(0.1) + toCents(0.2)` against `toCents(0.3)` in cents trivially
  // passes because cents are exact integers. This test pins the property
  // explicitly so a future refactor that drops the cents brand fails loudly.
  it('avoids the 0.1 + 0.2 !== 0.3 float bug (cents-internal proof)', () => {
    const entries: Entry[] = [
      makeEntry('debit', ACC_A, 0.1),
      makeEntry('debit', ACC_A, 0.2),
      makeEntry('credit', ACC_B, 0.3),
    ];
    expect(isTransactionBalanced(entries)).toBe(true);
  });
});
