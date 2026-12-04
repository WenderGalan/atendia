import type { FastifyInstance } from 'fastify';
import { schema } from '../openapi.js';
import { updateAccount, changePassword } from '../controllers/account.controller.js';

export function registerAccountRoutes(app: FastifyInstance) {
  app.put('/api/account', schema('Atualizar dados da conta', 'Account'), updateAccount);
  app.put(
    '/api/account/password',
    {
      ...schema('Alterar senha da conta', 'Account'),
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    },
    changePassword,
  );
}
