import type { FastifyReply } from 'fastify';
import { DomainError } from '../domain/errors.js';

// The expected-exception channel for the HTTP layer. `DomainError` subclasses
// carry their own `httpStatus` and `code`; anything else is a programmer bug
// and gets rethrown to Fastify's default 500 handler so the stack survives in
// logs and the `{ code, message }` envelope stays reserved for *expected*
// failures. Both 4xx (e.g. DuplicateIdError → 409) and 5xx (e.g.
// UnknownAccountInBatchError → 500) DomainErrors flow through the same branch.
export function mapError(reply: FastifyReply, err: unknown): FastifyReply {
  if (err instanceof DomainError) {
    return reply.code(err.httpStatus).send({ code: err.code, message: err.message });
  }
  throw err;
}
