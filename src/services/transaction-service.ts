import { randomUUID } from 'node:crypto';
import {
  AccountNotFoundError,
  DuplicateIdError,
  NegativeBalanceError,
  UnbalancedTransactionError,
} from '../domain/errors.js';
import { applyEntryToAccount, sumByDirection } from '../domain/ledger.js';
import { toCents } from '../domain/money.js';
import type {
  Account,
  AccountId,
  Direction,
  Entry,
  EntryId,
  Transaction,
  TransactionId,
} from '../domain/types.js';
import type { AccountStore } from '../stores/account-store.js';
import type { TransactionStore } from '../stores/transaction-store.js';

// The service-layer input. `accountId` (camelCase) is the post-transform name
// produced by `EntryInputSchema`; `amount` is still USD at this layer because
// the schema deliberately does NOT convert. The USD → cents boundary lives
// here, in `create`, so the cents-internal invariant has one source of truth.
export interface EntryServiceInput {
  readonly id?: string;
  readonly direction: Direction;
  readonly accountId: string;
  readonly amount: number;
}

export interface CreateTransactionServiceInput {
  readonly id?: string;
  readonly name?: string;
  readonly entries: ReadonlyArray<EntryServiceInput>;
}

export interface CreateTransactionResult {
  readonly transaction: Transaction;
  readonly created: boolean;
}

// Idempotency contract (mirrors `AccountService`):
//   - same id + canonical-equal payload → 200, return the existing record.
//   - same id + ANY observable divergence → throw `DuplicateIdError` (409).
//
// Canonical form for a transaction = `name` (strict ===) + sorted multiset of
// `(direction, accountId, amountCents)` triples. Entry ids are excluded
// because they are *internal identity*, not part of the request's intent;
// clients commonly omit them on retry, and the server generates fresh ones
// each call.
//
// Note on `EmptyEntriesError`: the empty-entries invariant is owned by zod's
// `entries: z.array(...).min(1)` in `CreateTransactionBodySchema`. The service
// does NOT re-check it here — fewer lines, single source of truth. If this
// service ever gains programmatic (non-HTTP) callers (e.g. a CLI seeder or an
// internal job), re-introduce the throw so the invariant survives at this layer
// too. The `EmptyEntriesError` class is kept in `domain/errors.ts` for that
// future use.
export class TransactionService {
  readonly #accounts: AccountStore;
  readonly #transactions: TransactionStore;

  constructor(accounts: AccountStore, transactions: TransactionStore) {
    this.#accounts = accounts;
    this.#transactions = transactions;
  }

  create(input: CreateTransactionServiceInput): CreateTransactionResult {
    // The cast is the single laundering point. Caller-supplied ids have
    // passed the v4 regex in `CreateTransactionBodySchema`; generated ids
    // come from `crypto.randomUUID()` which is v4 by spec.
    const id = (input.id ?? randomUUID()) as TransactionId;

    // Materialize: USD → Cents, stamp absent entry ids. This is the only
    // place USD touches cents on the write path.
    const entries: ReadonlyArray<Entry> = input.entries.map((e) => ({
      id: (e.id ?? randomUUID()) as EntryId,
      direction: e.direction,
      accountId: e.accountId as AccountId,
      amount: toCents(e.amount),
    }));

    const candidate: Transaction = { id, name: input.name, entries };

    // Idempotency runs BEFORE invariant checks. A matching retry of an
    // already-applied transaction skips the balance/account work entirely;
    // a conflicting retry of a known id returns 409 even if the body is
    // also unbalanced — 409 ("you already did something different with
    // this id") is a more actionable signal than 422.
    const existing = this.#transactions.get(id);
    if (existing !== undefined) {
      if (this.#canonicalEqual(existing, candidate)) {
        return { transaction: existing, created: false };
      }
      throw new DuplicateIdError('transaction', id);
    }

    // Balance check (integer cents — no float drift possible).
    const { debit, credit } = sumByDirection(entries);
    if ((debit as number) !== (credit as number)) {
      throw new UnbalancedTransactionError(debit as number, credit as number);
    }

    // Resolve + fold. The `working.get(...) ?? this.#accounts.get(...)`
    // pattern is *read-through*: a second entry against the same account
    // sees the running balance from the first, not the store's untouched
    // value. This is what makes multi-entry-to-same-account transactions
    // net correctly inside a single batch.
    const working = new Map<AccountId, Account>();
    for (const entry of entries) {
      const current = working.get(entry.accountId) ?? this.#accounts.get(entry.accountId);
      if (current === undefined) {
        throw new AccountNotFoundError(entry.accountId);
      }
      working.set(
        entry.accountId,
        applyEntryToAccount(current, entry.direction, entry.amount),
      );
    }

    // Non-negative check over the FINAL folded balances. An intermediate
    // dip is fine if the net stays non-negative — that's correct
    // double-entry behavior.
    for (const account of working.values()) {
      if ((account.balance as number) < 0) {
        throw new NegativeBalanceError(account.id, account.balance as number);
      }
    }

    // Atomic commit. Synchronous; no `await` between steps. The JS event
    // loop is the transaction boundary: nothing else can interleave between
    // the projection above and the writes below. `applyBatch` is two-phase
    // (validate-then-commit), so an unexpected unknown-id throw also leaves
    // the store untouched. If either of these properties ever has to change
    // (real DB, cluster, async audit hook), wrap this region in an explicit
    // transactional helper at that point — not before.
    this.#accounts.applyBatch(working);
    const stored = this.#transactions.create(candidate);
    return { transaction: stored, created: true };
  }

  get(id: string): Transaction | undefined {
    return this.#transactions.get(id as TransactionId);
  }

  #canonicalEqual(existing: Transaction, candidate: Transaction): boolean {
    if (existing.name !== candidate.name) return false;
    if (existing.entries.length !== candidate.entries.length) return false;
    const key = (e: Entry): string =>
      `${e.direction}|${e.accountId}|${e.amount as number}`;
    const a = existing.entries.map(key).sort();
    const b = candidate.entries.map(key).sort();
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }
}
