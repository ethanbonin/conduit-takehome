export abstract class DomainError extends Error {
  abstract readonly code: string;
  abstract readonly httpStatus: number;
}

export class AccountNotFoundError extends DomainError {
  override readonly name = 'AccountNotFoundError';
  readonly code = 'ACCOUNT_NOT_FOUND' as const;
  readonly httpStatus = 422 as const;

  constructor(public readonly accountId: string) {
    super(`Account not found: ${accountId}`);
  }
}

export class DuplicateIdError extends DomainError {
  override readonly name = 'DuplicateIdError';
  readonly code = 'DUPLICATE_ID' as const;
  readonly httpStatus = 409 as const;

  constructor(
    public readonly resource: 'account' | 'transaction',
    public readonly id: string,
  ) {
    super(`Duplicate ${resource} id: ${id}`);
  }
}

export class UnbalancedTransactionError extends DomainError {
  override readonly name = 'UnbalancedTransactionError';
  readonly code = 'UNBALANCED_TRANSACTION' as const;
  readonly httpStatus = 422 as const;

  constructor(
    public readonly debitCents: number,
    public readonly creditCents: number,
  ) {
    super(`Unbalanced transaction: debits=${debitCents}c credits=${creditCents}c`);
  }
}

export class NegativeBalanceError extends DomainError {
  override readonly name = 'NegativeBalanceError';
  readonly code = 'NEGATIVE_BALANCE' as const;
  readonly httpStatus = 422 as const;

  constructor(
    public readonly accountId: string,
    public readonly projectedCents: number,
  ) {
    super(`Account ${accountId} would go negative: ${projectedCents}c`);
  }
}

export class EmptyEntriesError extends DomainError {
  override readonly name = 'EmptyEntriesError';
  readonly code = 'EMPTY_ENTRIES' as const;
  readonly httpStatus = 422 as const;

  constructor() {
    super('Transaction must contain at least one entry');
  }
}

// Thrown by `AccountStore.applyBatch` when a precondition is violated — the
// store was asked to update an id it doesn't have. This is a logic bug in the
// caller (the service is expected to look up existence first), and it lives in
// the DomainError union deliberately: DomainError is the uniform expected-
// exception channel, not a "4xx-only" namespace. httpStatus 500 keeps it out
// of the user-facing surface while still flowing through the same handler.
export class UnknownAccountInBatchError extends DomainError {
  override readonly name = 'UnknownAccountInBatchError';
  readonly code = 'UNKNOWN_ACCOUNT_IN_BATCH' as const;
  readonly httpStatus = 500 as const;

  constructor(public readonly accountId: string) {
    super(`applyBatch: unknown account id ${accountId}`);
  }
}

export type DomainErrorInstance =
  | AccountNotFoundError
  | DuplicateIdError
  | UnbalancedTransactionError
  | NegativeBalanceError
  | EmptyEntriesError
  | UnknownAccountInBatchError;
