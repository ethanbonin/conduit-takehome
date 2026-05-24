import { describe, it, expect } from 'vitest';
import {
  AccountIdParamSchema,
  CreateAccountBodySchema,
  CreateTransactionBodySchema,
  DirectionSchema,
  EntryInputSchema,
  MoneyDollarsSchema,
  accountToWire,
  transactionToWire,
} from './schemas.js';
import { toCents, type Cents } from '../domain/money.js';
import type {
  Account,
  AccountId,
  EntryId,
  Transaction,
  TransactionId,
} from '../domain/types.js';

const V4_A = '71cde2aa-b9bc-496a-a6f1-34964d05e6fd';
const V4_B = 'fa967ec9-5be2-4c26-a874-7eeeabfc6da8';
const V4_C = 'dbf17d00-8701-4c4e-9fc5-6ae33c324309';
const V4_D = '3256dc3c-7b18-4a21-95c6-146747cf2971';
const V1 = '550e8400-e29b-11d4-a716-446655440000';

describe('DirectionSchema', () => {
  it.each(['debit', 'credit'])('accepts %s', (value) => {
    expect(DirectionSchema.parse(value)).toBe(value);
  });
  it.each(['DEBIT', '', 'other', null, undefined, 0])('rejects %p', (value) => {
    expect(DirectionSchema.safeParse(value).success).toBe(false);
  });
});

describe('MoneyDollarsSchema', () => {
  it.each([0, 0.01, 1.23, -1.23, 100, 19.99, 0.1 + 0.2])('accepts %s', (value) => {
    expect(MoneyDollarsSchema.safeParse(value).success).toBe(true);
  });
  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, '1.23'])(
    'rejects %p',
    (value) => {
      expect(MoneyDollarsSchema.safeParse(value).success).toBe(false);
    },
  );
  it('rejects 3-decimal value 0.001', () => {
    expect(MoneyDollarsSchema.safeParse(0.001).success).toBe(false);
  });
  it('rejects 0.005', () => {
    expect(MoneyDollarsSchema.safeParse(0.005).success).toBe(false);
  });
});

describe('AccountIdParamSchema', () => {
  it('accepts a v4 uuid', () => {
    expect(AccountIdParamSchema.parse({ id: V4_A })).toEqual({ id: V4_A });
  });
  it('rejects a v1 uuid', () => {
    expect(AccountIdParamSchema.safeParse({ id: V1 }).success).toBe(false);
  });
  it('rejects a non-uuid string', () => {
    expect(AccountIdParamSchema.safeParse({ id: 'not-a-uuid' }).success).toBe(false);
  });
  it('rejects missing id', () => {
    expect(AccountIdParamSchema.safeParse({}).success).toBe(false);
  });
});

describe('CreateAccountBodySchema', () => {
  it('accepts minimal body with only direction', () => {
    const parsed = CreateAccountBodySchema.parse({ direction: 'debit' });
    expect(parsed.direction).toBe('debit');
    expect(parsed.balance).toBeUndefined();
  });

  it('accepts a full body', () => {
    const parsed = CreateAccountBodySchema.parse({
      id: V4_A,
      name: 'Cash',
      direction: 'debit',
      balance: 100,
    });
    expect(parsed).toEqual({ id: V4_A, name: 'Cash', direction: 'debit', balance: 100 });
  });

  it('accepts balance: 0', () => {
    expect(CreateAccountBodySchema.parse({ direction: 'debit', balance: 0 }).balance).toBe(0);
  });

  it('rejects explicit balance: null', () => {
    expect(
      CreateAccountBodySchema.safeParse({ direction: 'debit', balance: null }).success,
    ).toBe(false);
  });

  it('rejects negative balance', () => {
    expect(
      CreateAccountBodySchema.safeParse({ direction: 'debit', balance: -1 }).success,
    ).toBe(false);
  });

  it('rejects 3-decimal balance', () => {
    expect(
      CreateAccountBodySchema.safeParse({ direction: 'debit', balance: 0.001 }).success,
    ).toBe(false);
  });

  it('rejects missing direction', () => {
    expect(CreateAccountBodySchema.safeParse({}).success).toBe(false);
  });

  it('rejects empty name', () => {
    expect(
      CreateAccountBodySchema.safeParse({ direction: 'debit', name: '' }).success,
    ).toBe(false);
  });

  it('rejects name > 200 chars', () => {
    expect(
      CreateAccountBodySchema.safeParse({ direction: 'debit', name: 'x'.repeat(201) })
        .success,
    ).toBe(false);
  });

  it('rejects unknown key (strict)', () => {
    expect(
      CreateAccountBodySchema.safeParse({ direction: 'debit', foo: 1 }).success,
    ).toBe(false);
  });

  it('rejects non-v4 id', () => {
    expect(
      CreateAccountBodySchema.safeParse({ direction: 'debit', id: V1 }).success,
    ).toBe(false);
  });
});

describe('EntryInputSchema', () => {
  const baseInput = { direction: 'debit' as const, account_id: V4_B, amount: 100 };

  it('renames account_id → accountId via transform', () => {
    const parsed = EntryInputSchema.parse(baseInput);
    expect(parsed.accountId).toBe(V4_B);
    expect(Object.keys(parsed)).not.toContain('account_id');
  });

  it('preserves provided entry id', () => {
    const parsed = EntryInputSchema.parse({ ...baseInput, id: V4_A });
    expect(parsed.id).toBe(V4_A);
  });

  it('rejects amount: 0 (must be positive)', () => {
    expect(EntryInputSchema.safeParse({ ...baseInput, amount: 0 }).success).toBe(false);
  });

  it('rejects negative amount', () => {
    expect(EntryInputSchema.safeParse({ ...baseInput, amount: -1 }).success).toBe(false);
  });

  it('rejects unknown key (strict)', () => {
    expect(
      EntryInputSchema.safeParse({ ...baseInput, extra: 1 }).success,
    ).toBe(false);
  });

  it('strict runs before transform: input with post-transform `accountId` key is rejected', () => {
    const result = EntryInputSchema.safeParse({ ...baseInput, accountId: 'sneaky' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const codes = result.error.issues.map((i) => i.code);
      expect(codes).toContain('unrecognized_keys');
    }
  });

  it('rejects non-v4 account_id', () => {
    expect(
      EntryInputSchema.safeParse({ ...baseInput, account_id: V1 }).success,
    ).toBe(false);
  });

  it('rejects missing account_id', () => {
    expect(
      EntryInputSchema.safeParse({ direction: 'debit', amount: 100 }).success,
    ).toBe(false);
  });
});

describe('CreateTransactionBodySchema', () => {
  const entry = (overrides: Partial<{ id: string; account_id: string; amount: number }> = {}) => ({
    direction: 'debit' as const,
    account_id: V4_B,
    amount: 100,
    ...overrides,
  });

  it('accepts minimal body with one entry', () => {
    const parsed = CreateTransactionBodySchema.parse({ entries: [entry()] });
    expect(parsed.entries[0]?.accountId).toBe(V4_B);
  });

  it('accepts body with id and name', () => {
    const parsed = CreateTransactionBodySchema.parse({
      id: V4_D,
      name: 'rent',
      entries: [entry()],
    });
    expect(parsed.id).toBe(V4_D);
    expect(parsed.name).toBe('rent');
  });

  it('rejects empty entries array', () => {
    expect(CreateTransactionBodySchema.safeParse({ entries: [] }).success).toBe(false);
  });

  it('rejects duplicate explicit entry ids', () => {
    const result = CreateTransactionBodySchema.safeParse({
      entries: [entry({ id: V4_A }), entry({ id: V4_A, account_id: V4_C })],
    });
    expect(result.success).toBe(false);
  });

  it('accepts entries that omit ids (no false duplicate)', () => {
    const result = CreateTransactionBodySchema.safeParse({
      entries: [entry(), entry({ account_id: V4_C })],
    });
    expect(result.success).toBe(true);
  });

  it('accepts one entry with id and one without', () => {
    const result = CreateTransactionBodySchema.safeParse({
      entries: [entry({ id: V4_A }), entry({ account_id: V4_C })],
    });
    expect(result.success).toBe(true);
  });

  it('reports the nested path on a child failure', () => {
    const result = CreateTransactionBodySchema.safeParse({
      entries: [entry({ amount: 1.234 })],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const hit = result.error.issues.find((i) => i.path.join('.').includes('entries.0.amount'));
      expect(hit).toBeDefined();
    }
  });

  it('rejects unknown top-level key (strict)', () => {
    expect(
      CreateTransactionBodySchema.safeParse({ entries: [entry()], foo: 1 }).success,
    ).toBe(false);
  });
});

describe('accountToWire', () => {
  const buildAccount = (name: string | undefined): Account => ({
    id: V4_A as AccountId,
    name,
    direction: 'debit',
    balance: toCents(12.34) as Cents,
  });

  it('converts cents balance to dollars', () => {
    expect(accountToWire(buildAccount('Cash')).balance).toBe(12.34);
  });

  it('emits name as null when domain name is undefined', () => {
    const wire = accountToWire(buildAccount(undefined));
    expect(wire.name).toBeNull();
  });

  it('preserves name string when set', () => {
    expect(accountToWire(buildAccount('Cash')).name).toBe('Cash');
  });

  it('echoes direction and id', () => {
    const wire = accountToWire(buildAccount('Cash'));
    expect(wire.direction).toBe('debit');
    expect(wire.id).toBe(V4_A);
  });
});

describe('transactionToWire', () => {
  const buildTransaction = (name: string | undefined): Transaction => ({
    id: V4_D as TransactionId,
    name,
    entries: [
      {
        id: V4_A as EntryId,
        direction: 'debit',
        accountId: V4_B as AccountId,
        amount: toCents(100) as Cents,
      },
      {
        id: V4_C as EntryId,
        direction: 'credit',
        accountId: V4_B as AccountId,
        amount: toCents(50) as Cents,
      },
    ],
  });

  it('renames accountId → account_id and converts amounts', () => {
    const wire = transactionToWire(buildTransaction('payroll'));
    const first = wire.entries[0];
    expect(first).toBeDefined();
    if (first !== undefined) {
      expect(first.account_id).toBe(V4_B);
      expect(first.amount).toBe(100);
      expect(Object.keys(first)).not.toContain('accountId');
    }
    expect(wire.entries[1]?.amount).toBe(50);
  });

  it('emits name as null when undefined', () => {
    expect(transactionToWire(buildTransaction(undefined)).name).toBeNull();
  });

  it('preserves a present name', () => {
    expect(transactionToWire(buildTransaction('rent')).name).toBe('rent');
  });

  it('returns empty entries array for empty input (type-permitted)', () => {
    const t: Transaction = {
      id: V4_D as TransactionId,
      name: undefined,
      entries: [],
    };
    expect(transactionToWire(t).entries).toEqual([]);
  });
});
