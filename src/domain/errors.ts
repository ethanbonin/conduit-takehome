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

export type DomainErrorInstance =
  | AccountNotFoundError
  | DuplicateIdError
  | UnbalancedTransactionError
  | NegativeBalanceError
  | EmptyEntriesError;
