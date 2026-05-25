import type { FastifyPluginAsync } from 'fastify';
import { AccountIdParamSchema, CreateAccountBodySchema, accountToWire } from './schemas.js';
import { AccountService } from '../services/account-service.js';
import type { AccountStore } from '../stores/account-store.js';
import { mapError } from './error-mapper.js';
import { errorReply, successReply } from './response.js';

interface AccountsPluginOpts {
  readonly accounts: AccountStore;
}

export const accountRoutes: FastifyPluginAsync<AccountsPluginOpts> = async (app, opts) => {
  const service = new AccountService(opts.accounts);

  app.post('/accounts', async (request, reply) => {
    const parsed = CreateAccountBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return errorReply(reply, 400, parsed.error.issues[0]?.message ?? 'invalid body');
    }
    try {
      const { account, created } = service.create(parsed.data);
      return successReply(reply, created ? 201 : 200, accountToWire(account));
    } catch (err) {
      return mapError(reply, err);
    }
  });

  app.get('/accounts/:id', async (request, reply) => {
    const parsed = AccountIdParamSchema.safeParse(request.params);
    if (!parsed.success) {
      return errorReply(reply, 400, parsed.error.issues[0]?.message ?? 'invalid id');
    }
    const account = service.get(parsed.data.id);
    if (account === undefined) {
      return errorReply(reply, 404, `Account not found: ${parsed.data.id}`);
    }
    return successReply(reply, 200, accountToWire(account));
  });
};
