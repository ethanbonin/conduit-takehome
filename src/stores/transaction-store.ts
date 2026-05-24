import type { Transaction, TransactionId } from '../domain/types.js';
import { DuplicateIdError } from '../domain/errors.js';

export interface TransactionStore {
  /**
   * Insert a fully-formed `Transaction`. The service layer is responsible for
   * assembling the aggregate (id-stamping entries, balancing debits/credits,
   * verifying account existence) BEFORE calling `create` — the store is a
   * thin write-through and only enforces id uniqueness.
   *
   * Throws `DuplicateIdError('transaction', id)` if `id` already exists.
   */
  create(transaction: Transaction): Transaction;
  get(id: TransactionId): Transaction | undefined;
  has(id: TransactionId): boolean;
}

export class InMemoryTransactionStore implements TransactionStore {
  readonly #transactions = new Map<TransactionId, Transaction>();

  create(transaction: Transaction): Transaction {
    if (this.#transactions.has(transaction.id)) {
      throw new DuplicateIdError('transaction', transaction.id);
    }
    this.#transactions.set(transaction.id, transaction);
    return transaction;
  }

  get(id: TransactionId): Transaction | undefined {
    return this.#transactions.get(id);
  }

  has(id: TransactionId): boolean {
    return this.#transactions.has(id);
  }
}
