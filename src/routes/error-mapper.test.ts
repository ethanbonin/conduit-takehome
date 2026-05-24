import { describe, expect, it, vi } from 'vitest';
import type { FastifyReply } from 'fastify';
import { DuplicateIdError } from '../domain/errors.js';
import { mapError } from './error-mapper.js';

function makeReplyStub(): {
  reply: FastifyReply;
  code: ReturnType<typeof vi.fn>;
  send: ReturnType<typeof vi.fn>;
} {
  const code = vi.fn().mockReturnThis();
  const send = vi.fn().mockReturnThis();
  // The full FastifyReply surface is large; the mapper only touches `code`
  // and `send`. A targeted stub keeps the test honest about that contract.
  const reply = { code, send } as unknown as FastifyReply;
  return { reply, code, send };
}

describe('mapError', () => {
  it('translates a DomainError into reply.code + send with {code, message}', () => {
    const { reply, code, send } = makeReplyStub();
    const err = new DuplicateIdError('account', 'x');
    const returned = mapError(reply, err);
    expect(code).toHaveBeenCalledWith(409);
    expect(send).toHaveBeenCalledWith({
      code: 'DUPLICATE_ID',
      message: 'Duplicate account id: x',
    });
    expect(returned).toBe(reply);
  });

  it('rethrows a non-DomainError instance unchanged', () => {
    const { reply, code, send } = makeReplyStub();
    const err = new TypeError('boom');
    expect(() => mapError(reply, err)).toThrow(err);
    expect(code).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('rethrows a non-Error thrown value (e.g. a bare string) verbatim', () => {
    const { reply } = makeReplyStub();
    expect(() => mapError(reply, 'oops')).toThrow('oops');
  });
});
