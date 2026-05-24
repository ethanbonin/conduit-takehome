import { beforeEach, describe, expect, it } from 'vitest';
import { DuplicateIdError } from '../domain/errors.js';
import { InMemoryAccountStore } from '../stores/account-store.js';
import { AccountService } from './account-service.js';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ID_A = '71cde2aa-b9bc-496a-a6f1-34964d05e6fd';
const ID_B = 'fa967ec9-5be2-4c26-a874-7eeeabfc6da8';

// Sentinel form so callers can pass `name: undefined` explicitly without a JS
// default-param swallowing it. CLAUDE.md warns about this exact footgun.
type CreateArgs = Parameters<AccountService['create']>[0];

let store: InMemoryAccountStore;
let svc: AccountService;

beforeEach(() => {
  store = new InMemoryAccountStore();
  svc = new AccountService(store);
});

describe('AccountService.create — id resolution', () => {
  it('generates a v4 UUID when no id is provided', () => {
    const { account, created } = svc.create({ direction: 'debit' });
    expect(created).toBe(true);
    expect(account.id).toMatch(V4);
  });

  it('respects a caller-supplied id verbatim', () => {
    const { account } = svc.create({ id: ID_A, direction: 'debit' });
    expect(account.id).toBe(ID_A);
  });

  it('two no-id creates produce distinct accounts (server-generated ids differ)', () => {
    const { account: a } = svc.create({ direction: 'debit' });
    const { account: b } = svc.create({ direction: 'debit' });
    expect(a.id).not.toBe(b.id);
  });
});

describe('AccountService.create — defaults and field round-trip', () => {
  it('defaults balance to 0 when omitted', () => {
    const { account } = svc.create({ direction: 'debit' });
    expect(Object.is(account.balance, 0)).toBe(true);
  });

  it('accepts an explicit balance: 0 and stores exactly 0 (not -0)', () => {
    const { account } = svc.create({ direction: 'debit', balance: 0 });
    expect(Object.is(account.balance, 0)).toBe(true);
  });

  it('converts USD balance to cents (12.34 → 1234)', () => {
    const { account } = svc.create({ direction: 'debit', balance: 12.34 });
    expect(account.balance).toBe(1234);
  });

  it('preserves name verbatim when provided', () => {
    const { account } = svc.create({ direction: 'credit', name: 'Cash' });
    expect(account.name).toBe('Cash');
  });

  it('round-trips name: undefined verbatim (no coercion to null)', () => {
    const args: CreateArgs = { direction: 'credit', name: undefined };
    const { account } = svc.create(args);
    expect(account.name).toBeUndefined();
  });

  it('persists the account in the store under the resolved id', () => {
    const { account } = svc.create({ id: ID_A, direction: 'debit', balance: 5 });
    expect(store.get(account.id)).toBe(account);
  });
});

describe('AccountService.create — idempotent match', () => {
  it('a retry with identical payload returns {created: false} and the same reference', () => {
    const first = svc.create({ id: ID_A, name: 'Cash', direction: 'debit', balance: 10 });
    const second = svc.create({ id: ID_A, name: 'Cash', direction: 'debit', balance: 10 });
    expect(second.created).toBe(false);
    expect(second.account).toBe(first.account);
  });

  it('a retry with omitted balance on both calls matches (both → 0 cents)', () => {
    const first = svc.create({ id: ID_A, direction: 'debit' });
    const second = svc.create({ id: ID_A, direction: 'debit' });
    expect(second.created).toBe(false);
    expect(second.account).toBe(first.account);
  });

  it('a retry with omitted name on both calls matches (undefined === undefined)', () => {
    const first = svc.create({ id: ID_A, direction: 'debit', balance: 5 });
    const second = svc.create({ id: ID_A, direction: 'debit', balance: 5 });
    expect(second.created).toBe(false);
    expect(second.account).toBe(first.account);
  });

  it('a retry where balance is dollars-equivalent (10 vs 10.00) matches in cents', () => {
    const first = svc.create({ id: ID_A, direction: 'debit', balance: 10 });
    const second = svc.create({ id: ID_A, direction: 'debit', balance: 10.0 });
    expect(second.created).toBe(false);
    expect(second.account).toBe(first.account);
  });
});

describe('AccountService.create — idempotent mismatch (409 path)', () => {
  it('throws DuplicateIdError when name differs', () => {
    svc.create({ id: ID_A, name: 'A', direction: 'debit' });
    expect(() => svc.create({ id: ID_A, name: 'B', direction: 'debit' })).toThrow(
      DuplicateIdError,
    );
  });

  it('throws DuplicateIdError when direction differs', () => {
    svc.create({ id: ID_A, direction: 'debit' });
    expect(() => svc.create({ id: ID_A, direction: 'credit' })).toThrow(DuplicateIdError);
  });

  it('throws DuplicateIdError when balance differs', () => {
    svc.create({ id: ID_A, direction: 'debit', balance: 10 });
    expect(() => svc.create({ id: ID_A, direction: 'debit', balance: 11 })).toThrow(
      DuplicateIdError,
    );
  });

  it('treats omitted-name ≠ explicit-name as a mismatch (strict ===)', () => {
    svc.create({ id: ID_A, direction: 'debit' });
    expect(() => svc.create({ id: ID_A, name: 'Cash', direction: 'debit' })).toThrow(
      DuplicateIdError,
    );
  });

  it('treats explicit-name ≠ omitted-name as a mismatch (symmetric)', () => {
    svc.create({ id: ID_A, name: 'Cash', direction: 'debit' });
    const args: CreateArgs = { id: ID_A, direction: 'debit', name: undefined };
    expect(() => svc.create(args)).toThrow(DuplicateIdError);
  });

  it('the thrown error carries code, httpStatus, resource, and id', () => {
    svc.create({ id: ID_A, direction: 'debit' });
    let caught: unknown;
    try {
      svc.create({ id: ID_A, direction: 'credit' });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(DuplicateIdError);
    const err = caught as DuplicateIdError;
    expect(err.code).toBe('DUPLICATE_ID');
    expect(err.httpStatus).toBe(409);
    expect(err.resource).toBe('account');
    expect(err.id).toBe(ID_A);
  });

  it('does not mutate the stored account when a mismatch throws', () => {
    const { account: original } = svc.create({
      id: ID_A,
      name: 'Cash',
      direction: 'debit',
      balance: 100,
    });
    expect(() => svc.create({ id: ID_A, name: 'Other', direction: 'debit' })).toThrow();
    expect(store.get(original.id)).toBe(original);
  });
});

describe('AccountService.get', () => {
  it('returns the stored account by reference', () => {
    const { account } = svc.create({ id: ID_A, direction: 'debit' });
    expect(svc.get(ID_A)).toBe(account);
  });

  it('returns undefined for an unknown id', () => {
    expect(svc.get(ID_B)).toBeUndefined();
  });
});
