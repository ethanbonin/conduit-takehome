import type { Account, AccountId, Direction } from '../domain/types.js';
import type { Cents } from '../domain/money.js';
import { DuplicateIdError, UnknownAccountInBatchError } from '../domain/errors.js';

export interface CreateAccountInput {
  readonly id: AccountId;
  readonly name: string | undefined;
  readonly direction: Direction;
  readonly balance: Cents;
}

export interface AccountStore {
  create(input: CreateAccountInput): Account;
  get(id: AccountId): Account | undefined;
  has(id: AccountId): boolean;
  /**
   * Atomically replace many accounts. Two-phase:
   *   1. Validate that every id in `updates` already exists in the store.
   *   2. Only after all ids pass, write every entry.
   *
   * If any id is unknown, throws `UnknownAccountInBatchError` BEFORE writing
   * anything — the store is left exactly as it was. This all-or-nothing
   * guarantee is what the service layer relies on to safely apply a
   * double-entry transaction's balance updates across multiple accounts.
   *
   * The unknown-id condition is a programmer error: the service is expected
   * to verify existence (via `has`/`get`) before assembling the updates map.
   * The error is therefore mapped to 5xx by the global error handler, not
   * 4xx — see `UnknownAccountInBatchError` for the rationale.
   */
  applyBatch(updates: ReadonlyMap<AccountId, Account>): void;
}

// Defense-in-depth note: we considered `Object.freeze`-ing every stored
// Account (and/or returning a structuredClone from `get`) so that callers who
// `as`-strip the `readonly` brand still cannot mutate state in place. We chose
// not to do that here. Reasons: (1) `Account` is structurally `readonly` so TS
// already prevents mutation at the type level for first-party callers; (2) we
// control every caller in this codebase; (3) freezing has a real, if small,
// per-create / per-batch-entry cost. If/when a plugin surface or untrusted
// in-process caller is introduced, the right places to add freezing are
// inside `create` (after constructing the Account) and inside the phase-2
// loop of `applyBatch` — e.g. `this.#accounts.set(id, Object.freeze({ ...next }))`.
export class InMemoryAccountStore implements AccountStore {
  readonly #accounts = new Map<AccountId, Account>();

  create(input: CreateAccountInput): Account {
    if (this.#accounts.has(input.id)) {
      throw new DuplicateIdError('account', input.id);
    }
    const account: Account = {
      id: input.id,
      name: input.name,
      direction: input.direction,
      balance: input.balance,
    };
    this.#accounts.set(input.id, account);
    return account;
  }

  get(id: AccountId): Account | undefined {
    return this.#accounts.get(id);
  }

  has(id: AccountId): boolean {
    return this.#accounts.has(id);
  }

  applyBatch(updates: ReadonlyMap<AccountId, Account>): void {
    for (const id of updates.keys()) {
      if (!this.#accounts.has(id)) {
        throw new UnknownAccountInBatchError(id);
      }
    }
    for (const [id, next] of updates) {
      this.#accounts.set(id, next);
    }
  }
}
