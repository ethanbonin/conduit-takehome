import type { FastifyPluginAsync } from 'fastify';
import { CreateTransactionBodySchema, transactionToWire } from './schemas.js';
import { TransactionService } from '../services/transaction-service.js';
import type { AccountStore } from '../stores/account-store.js';
import type { TransactionStore } from '../stores/transaction-store.js';
import { mapError } from './error-mapper.js';
import { errorReply, successReply } from './response.js';

interface TransactionsPluginOpts {
  readonly accounts: AccountStore;
  readonly transactions: TransactionStore;
}

export const transactionRoutes: FastifyPluginAsync<TransactionsPluginOpts> = async (
  app,
  opts,
) => {
  const service = new TransactionService(opts.accounts, opts.transactions);

  app.post('/transactions', async (request, reply) => {
    const parsed = CreateTransactionBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return errorReply(reply, 400, parsed.error.issues[0]?.message ?? 'invalid body');
    }
    try {
      const { transaction, created } = service.create(parsed.data);
      return successReply(reply, created ? 201 : 200, transactionToWire(transaction));
    } catch (err) {
      return mapError(reply, err);
    }
  });
};
