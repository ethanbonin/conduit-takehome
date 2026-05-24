import { z } from 'zod';
import type { Account, Transaction } from '../domain/types.js';
import { fromCents } from '../domain/money.js';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const uuidV4 = z.string().regex(UUID_V4, 'must be a UUID v4');

export const DirectionSchema = z.enum(['debit', 'credit']);

export const MoneyDollarsSchema = z
  .number()
  .finite()
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, {
    message: 'amount must have at most 2 decimal places',
  });

export const AccountIdParamSchema = z.object({ id: uuidV4 });

// `balance` is optional (caller may omit). When present it must be a finite
// non-negative number with ≤2 decimal places. An explicit `null` is rejected
// because finance values should be unambiguous at the API boundary —
// missing key signals "use the default", null signals nothing useful.
export const CreateAccountBodySchema = z
  .object({
    id: uuidV4.optional(),
    name: z.string().min(1).max(200).optional(),
    direction: DirectionSchema,
    balance: MoneyDollarsSchema.refine((n) => n >= 0, {
      message: 'balance must be non-negative',
    }).optional(),
  })
  .strict();

// `.strict()` runs on the raw input before `.transform()`, so unknown keys
// (including the post-transform name `accountId`) are rejected.
export const EntryInputSchema = z
  .object({
    id: uuidV4.optional(),
    direction: DirectionSchema,
    account_id: uuidV4,
    amount: MoneyDollarsSchema.refine((n) => n > 0, { message: 'amount must be positive' }),
  })
  .strict()
  .transform((v) => ({
    id: v.id,
    direction: v.direction,
    accountId: v.account_id,
    amount: v.amount,
  }));

export const CreateTransactionBodySchema = z
  .object({
    id: uuidV4.optional(),
    name: z.string().min(1).max(200).optional(),
    entries: z.array(EntryInputSchema).min(1),
  })
  .strict()
  .refine(
    (body) => {
      const ids = body.entries
        .map((e) => e.id)
        .filter((id): id is string => id !== undefined);
      return new Set(ids).size === ids.length;
    },
    { message: 'duplicate entry id', path: ['entries'] },
  );

export interface WireAccount {
  id: string;
  name: string | null;
  direction: 'debit' | 'credit';
  balance: number;
}

export interface WireEntry {
  id: string;
  direction: 'debit' | 'credit';
  account_id: string;
  amount: number;
}

export interface WireTransaction {
  id: string;
  name: string | null;
  entries: WireEntry[];
}

export function accountToWire(a: Account): WireAccount {
  return {
    id: a.id,
    name: a.name ?? null,
    direction: a.direction,
    balance: fromCents(a.balance),
  };
}

export function transactionToWire(t: Transaction): WireTransaction {
  return {
    id: t.id,
    name: t.name ?? null,
    entries: t.entries.map((e) => ({
      id: e.id,
      direction: e.direction,
      account_id: e.accountId,
      amount: fromCents(e.amount),
    })),
  };
}
