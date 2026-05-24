import { describe, it, expect } from 'vitest';
import {
  AccountNotFoundError,
  type DomainErrorInstance,
  DomainError,
  DuplicateIdError,
  EmptyEntriesError,
  NegativeBalanceError,
  UnbalancedTransactionError,
  UnknownAccountInBatchError,
} from './errors.js';

describe('AccountNotFoundError', () => {
  const err = new AccountNotFoundError('acc-1');
  it('has code ACCOUNT_NOT_FOUND', () => expect(err.code).toBe('ACCOUNT_NOT_FOUND'));
  it('has httpStatus 422', () => expect(err.httpStatus).toBe(422));
  it('has name AccountNotFoundError', () => expect(err.name).toBe('AccountNotFoundError'));
  it('carries accountId', () => expect(err.accountId).toBe('acc-1'));
  it('extends DomainError and Error', () => {
    expect(err).toBeInstanceOf(DomainError);
    expect(err).toBeInstanceOf(Error);
  });
  it('produces a stack trace', () => expect(typeof err.stack).toBe('string'));
  it('puts the id in the message', () => expect(err.message).toContain('acc-1'));
});

describe('DuplicateIdError', () => {
  const err = new DuplicateIdError('account', 'dup-id');
  it('has code DUPLICATE_ID', () => expect(err.code).toBe('DUPLICATE_ID'));
  it('has httpStatus 409', () => expect(err.httpStatus).toBe(409));
  it('has name DuplicateIdError', () => expect(err.name).toBe('DuplicateIdError'));
  it('carries resource + id', () => {
    expect(err.resource).toBe('account');
    expect(err.id).toBe('dup-id');
  });
  it('extends DomainError', () => expect(err).toBeInstanceOf(DomainError));
  it('supports transaction resource too', () => {
    const txErr = new DuplicateIdError('transaction', 'tx-id');
    expect(txErr.resource).toBe('transaction');
  });
});

describe('UnbalancedTransactionError', () => {
  const err = new UnbalancedTransactionError(1000, 900);
  it('has code UNBALANCED_TRANSACTION', () => expect(err.code).toBe('UNBALANCED_TRANSACTION'));
  it('has httpStatus 422', () => expect(err.httpStatus).toBe(422));
  it('has name UnbalancedTransactionError', () =>
    expect(err.name).toBe('UnbalancedTransactionError'));
  it('carries debit/credit cents', () => {
    expect(err.debitCents).toBe(1000);
    expect(err.creditCents).toBe(900);
  });
});

describe('NegativeBalanceError', () => {
  const err = new NegativeBalanceError('acc-2', -50);
  it('has code NEGATIVE_BALANCE', () => expect(err.code).toBe('NEGATIVE_BALANCE'));
  it('has httpStatus 422', () => expect(err.httpStatus).toBe(422));
  it('has name NegativeBalanceError', () => expect(err.name).toBe('NegativeBalanceError'));
  it('carries accountId + projectedCents', () => {
    expect(err.accountId).toBe('acc-2');
    expect(err.projectedCents).toBe(-50);
  });
});

describe('EmptyEntriesError', () => {
  const err = new EmptyEntriesError();
  it('has code EMPTY_ENTRIES', () => expect(err.code).toBe('EMPTY_ENTRIES'));
  it('has httpStatus 422', () => expect(err.httpStatus).toBe(422));
  it('has name EmptyEntriesError', () => expect(err.name).toBe('EmptyEntriesError'));
  it('extends DomainError', () => expect(err).toBeInstanceOf(DomainError));
});

describe('UnknownAccountInBatchError', () => {
  const err = new UnknownAccountInBatchError('acc-3');
  it('has code UNKNOWN_ACCOUNT_IN_BATCH', () =>
    expect(err.code).toBe('UNKNOWN_ACCOUNT_IN_BATCH'));
  it('has httpStatus 500', () => expect(err.httpStatus).toBe(500));
  it('has name UnknownAccountInBatchError', () =>
    expect(err.name).toBe('UnknownAccountInBatchError'));
  it('carries accountId', () => expect(err.accountId).toBe('acc-3'));
  it('extends DomainError', () => expect(err).toBeInstanceOf(DomainError));
  it('puts the id in the message', () => expect(err.message).toContain('acc-3'));
});

describe('DomainErrorInstance (discriminated union)', () => {
  // Exhaustive narrowing — TS forces a case per code; missing case = compile error.
  const summarize = (e: DomainErrorInstance): string => {
    switch (e.code) {
      case 'ACCOUNT_NOT_FOUND':
        return `not_found:${e.accountId}`;
      case 'DUPLICATE_ID':
        return `dup:${e.resource}:${e.id}`;
      case 'UNBALANCED_TRANSACTION':
        return `unbalanced:${e.debitCents}/${e.creditCents}`;
      case 'NEGATIVE_BALANCE':
        return `neg:${e.accountId}:${e.projectedCents}`;
      case 'EMPTY_ENTRIES':
        return 'empty';
      case 'UNKNOWN_ACCOUNT_IN_BATCH':
        return `batch-unknown:${e.accountId}`;
    }
  };

  it('narrows AccountNotFoundError', () => {
    expect(summarize(new AccountNotFoundError('a'))).toBe('not_found:a');
  });
  it('narrows DuplicateIdError', () => {
    expect(summarize(new DuplicateIdError('transaction', 't'))).toBe('dup:transaction:t');
  });
  it('narrows UnbalancedTransactionError', () => {
    expect(summarize(new UnbalancedTransactionError(1, 2))).toBe('unbalanced:1/2');
  });
  it('narrows NegativeBalanceError', () => {
    expect(summarize(new NegativeBalanceError('a', -1))).toBe('neg:a:-1');
  });
  it('narrows EmptyEntriesError', () => {
    expect(summarize(new EmptyEntriesError())).toBe('empty');
  });
  it('narrows UnknownAccountInBatchError', () => {
    expect(summarize(new UnknownAccountInBatchError('a'))).toBe('batch-unknown:a');
  });
});
