import { describe, expect, it, vi } from 'vitest';
import type { FastifyReply } from 'fastify';
import { errorReply, successReply } from './response.js';

function makeReplyStub(): {
  reply: FastifyReply;
  code: ReturnType<typeof vi.fn>;
  send: ReturnType<typeof vi.fn>;
} {
  const code = vi.fn().mockReturnThis();
  const send = vi.fn().mockReturnThis();
  const reply = { code, send } as unknown as FastifyReply;
  return { reply, code, send };
}

describe('successReply', () => {
  it('emits the unified envelope with data + a default 201 message', () => {
    const { reply, code, send } = makeReplyStub();
    successReply(reply, 201, { id: 'x' });
    expect(code).toHaveBeenCalledWith(201);
    expect(send).toHaveBeenCalledWith({
      success: true,
      statusCode: 201,
      message: 'Created',
      data: { id: 'x' },
    });
  });

  it('defaults to "OK" for 200', () => {
    const { reply, send } = makeReplyStub();
    successReply(reply, 200, { id: 'x' });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'OK', statusCode: 200 }),
    );
  });

  it('falls back to "HTTP <code>" for any non-default status', () => {
    const { reply, send } = makeReplyStub();
    successReply(reply, 202, { queued: true });
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ message: 'HTTP 202' }));
  });

  it('accepts an explicit message that overrides the default', () => {
    const { reply, send } = makeReplyStub();
    successReply(reply, 201, { id: 'x' }, 'resource created');
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ message: 'resource created' }));
  });
});

describe('errorReply', () => {
  it('emits the unified envelope with success=false and data=null', () => {
    const { reply, code, send } = makeReplyStub();
    errorReply(reply, 400, 'amount must be positive');
    expect(code).toHaveBeenCalledWith(400);
    expect(send).toHaveBeenCalledWith({
      success: false,
      statusCode: 400,
      message: 'amount must be positive',
      data: null,
    });
  });

  it('propagates the given status code into both reply.code and the body', () => {
    const { reply, code, send } = makeReplyStub();
    errorReply(reply, 422, 'unbalanced');
    expect(code).toHaveBeenCalledWith(422);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 422, success: false }),
    );
  });
});
