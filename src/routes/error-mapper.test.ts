import { describe, expect, it, vi } from 'vitest';
import type { FastifyReply } from 'fastify';
import { DuplicateIdError, UnbalancedTransactionError } from '../domain/errors.js';
import { mapError } from './error-mapper.js';

function makeReplyStub(): {
  reply: FastifyReply;
  code: ReturnType<typeof vi.fn>;
  send: ReturnType<typeof vi.fn>;
  logError: ReturnType<typeof vi.fn>;
} {
  const code = vi.fn().mockReturnThis();
  const send = vi.fn().mockReturnThis();
  const logError = vi.fn();
  // mapError now logs unknown errors via `reply.log.error`; the stub mirrors
  // exactly the surface the function touches.
  const reply = { code, send, log: { error: logError } } as unknown as FastifyReply;
  return { reply, code, send, logError };
}

describe('mapError — DomainError path', () => {
  it('translates a DomainError into the unified envelope at its httpStatus', () => {
    const { reply, code, send } = makeReplyStub();
    const err = new DuplicateIdError('account', 'x');
    mapError(reply, err);
    expect(code).toHaveBeenCalledWith(409);
    expect(send).toHaveBeenCalledWith({
      success: false,
      statusCode: 409,
      message: 'Duplicate account id: x',
      data: null,
    });
  });

  it('uses the DomainError subclass-specific httpStatus (e.g. 422)', () => {
    const { reply, code, send } = makeReplyStub();
    mapError(reply, new UnbalancedTransactionError(100, 50));
    expect(code).toHaveBeenCalledWith(422);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 422, success: false }),
    );
  });

  it('does not log a DomainError (it is an expected exception)', () => {
    const { reply, logError } = makeReplyStub();
    mapError(reply, new DuplicateIdError('account', 'x'));
    expect(logError).not.toHaveBeenCalled();
  });
});

describe('mapError — unknown error path (500)', () => {
  it('emits a 500 envelope with a generic safe message', () => {
    const { reply, code, send } = makeReplyStub();
    mapError(reply, new TypeError('internal boom'));
    expect(code).toHaveBeenCalledWith(500);
    expect(send).toHaveBeenCalledWith({
      success: false,
      statusCode: 500,
      message: 'Internal Server Error',
      data: null,
    });
  });

  it('logs the underlying error at error level (so the stack survives)', () => {
    const { reply, logError } = makeReplyStub();
    const err = new TypeError('internal boom');
    mapError(reply, err);
    expect(logError).toHaveBeenCalledWith(err, 'unexpected error in route handler');
  });

  it('handles a non-Error thrown value (e.g. a bare string) without leaking it', () => {
    const { reply, send, logError } = makeReplyStub();
    mapError(reply, 'oops');
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 500, message: 'Internal Server Error' }),
    );
    expect(logError).toHaveBeenCalledWith('oops', 'unexpected error in route handler');
  });
});
