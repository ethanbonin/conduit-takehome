import Fastify, { type FastifyInstance } from 'fastify';
import sensible from '@fastify/sensible';
import { env } from './config/env.js';
import { healthRoutes } from './routes/health.js';
import { accountRoutes } from './routes/accounts.js';
import { transactionRoutes } from './routes/transactions.js';
import { InMemoryAccountStore } from './stores/account-store.js';
import { InMemoryTransactionStore } from './stores/transaction-store.js';

export function buildApp(): FastifyInstance {
  const app = Fastify({
    logger:
      env.NODE_ENV === 'test'
        ? false
        : {
            level: env.LOG_LEVEL,
            transport:
              env.NODE_ENV === 'development'
                ? {
                    target: 'pino-pretty',
                    options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
                  }
                : undefined,
          },
  });

  const accounts = new InMemoryAccountStore();
  const transactions = new InMemoryTransactionStore();

  app.register(sensible);
  app.register(healthRoutes);
  app.register(accountRoutes, { accounts });
  app.register(transactionRoutes, { accounts, transactions });

  return app;
}
