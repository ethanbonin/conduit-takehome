import type { FastifyReply } from 'fastify';

// Unified response envelope. Every route — success or failure, validation or
// domain — returns this exact shape. Clients destructure `data` on success
// and rely on `statusCode` + `success` for HTTP-level branching. `message` is
// human-readable; there is intentionally no machine-readable error `code`
// field, so two domain failures that share an httpStatus (e.g. all the 422s)
// must be discriminated by the message string at the client.
export interface ApiResponse<T> {
  readonly success: boolean;
  readonly statusCode: number;
  readonly message: string;
  readonly data: T | null;
}

const DEFAULT_SUCCESS_MESSAGES: Readonly<Record<number, string>> = {
  200: 'OK',
  201: 'Created',
  204: 'No Content',
};

export function successReply<T>(
  reply: FastifyReply,
  statusCode: number,
  data: T,
  message?: string,
): FastifyReply {
  const body: ApiResponse<T> = {
    success: true,
    statusCode,
    message: message ?? DEFAULT_SUCCESS_MESSAGES[statusCode] ?? `HTTP ${statusCode}`,
    data,
  };
  return reply.code(statusCode).send(body);
}

export function errorReply(
  reply: FastifyReply,
  statusCode: number,
  message: string,
): FastifyReply {
  const body: ApiResponse<null> = {
    success: false,
    statusCode,
    message,
    data: null,
  };
  return reply.code(statusCode).send(body);
}
