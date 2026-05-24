import type { FastifyPluginAsync } from 'fastify';
import { AccountIdParamSchema, CreateAccountBodySchema, accountToWire } from './schemas.js';
import { AccountService } from '../services/account-service.js';
import type { AccountStore } from '../stores/account-store.js';
import { mapError } from './error-mapper.js';

interface AccountsPluginOpts {
  readonly accounts: AccountStore;
}

export const accountRoutes: FastifyPluginAsync<AccountsPluginOpts> = async (app, opts) => {
  const service = new AccountService(opts.accounts);

  app.post('/accounts', async (request, reply) => {
    const parsed = CreateAccountBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.badRequest(parsed.error.issues[0]?.message ?? 'invalid body');
    }
    try {
      const { account, created } = service.create(parsed.data);
      return reply.code(created ? 201 : 200).send(accountToWire(account));
    } catch (err) {
      return mapError(reply, err);
    }
  });

  app.get('/accounts/:id', async (request, reply) => {
    const parsed = AccountIdParamSchema.safeParse(request.params);
    if (!parsed.success) {
      return reply.badRequest(parsed.error.issues[0]?.message ?? 'invalid id');
    }
    const account = service.get(parsed.data.id);
    if (account === undefined) {
      return reply.notFound(`Account not found: ${parsed.data.id}`);
    }
    return reply.send(accountToWire(account));
  });
};
