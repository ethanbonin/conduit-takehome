import type { FastifyReply } from 'fastify';
import { DomainError } from '../domain/errors.js';
import { errorReply } from './response.js';

// Single error channel for the HTTP layer. `DomainError` subclasses carry
// their own `httpStatus` and surface their `message` verbatim. Anything else
// is a programmer bug — log it at error level so the stack survives, then
// emit a generic 500 envelope. Internal error details never reach the client.
export function mapError(reply: FastifyReply, err: unknown): FastifyReply {
  if (err instanceof DomainError) {
    return errorReply(reply, err.httpStatus, err.message);
  }
  reply.log.error(err, 'unexpected error in route handler');
  return errorReply(reply, 500, 'Internal Server Error');
}
