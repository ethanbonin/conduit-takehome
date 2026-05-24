import { randomUUID } from 'node:crypto';
import { DuplicateIdError } from '../domain/errors.js';
import { toCents } from '../domain/money.js';
import type { Account, AccountId, Direction } from '../domain/types.js';
import type { AccountStore } from '../stores/account-store.js';

export interface CreateAccountServiceInput {
  readonly id?: string;
  readonly name?: string;
  readonly direction: Direction;
  readonly balance?: number;
}

export interface CreateAccountResult {
  readonly account: Account;
  readonly created: boolean;
}

// Idempotency: a retry that carries the same id and a byte-for-byte equivalent
// payload (name, direction, balance-in-cents) returns the existing record with
// `created: false`. A retry that differs on ANY observable field throws
// `DuplicateIdError`. Field absence is treated as distinct from any explicit
// value — this generalizes the schema's "explicit null is rejected" stance to
// retries, so a client that thinks it set `name` but didn't will not silently
// succeed.
export class AccountService {
  readonly #accounts: AccountStore;

  constructor(accounts: AccountStore) {
    this.#accounts = accounts;
  }

  create(input: CreateAccountServiceInput): CreateAccountResult {
    // The cast is the single laundering point for the brand. Caller-supplied
    // ids have passed the v4 regex in `CreateAccountBodySchema`; generated ids
    // come from `crypto.randomUUID()` which is v4 by spec. Either way, the
    // string is a valid v4 UUID at this line.
    const id = (input.id ?? randomUUID()) as AccountId;
    const balanceCents = toCents(input.balance ?? 0);

    const existing = this.#accounts.get(id);
    if (existing !== undefined) {
      const sameName = existing.name === input.name;
      const sameDirection = existing.direction === input.direction;
      const sameBalance = (existing.balance as number) === (balanceCents as number);
      if (sameName && sameDirection && sameBalance) {
        return { account: existing, created: false };
      }
      throw new DuplicateIdError('account', id);
    }

    const account = this.#accounts.create({
      id,
      name: input.name,
      direction: input.direction,
      balance: balanceCents,
    });
    return { account, created: true };
  }

  get(id: string): Account | undefined {
    return this.#accounts.get(id as AccountId);
  }
}
