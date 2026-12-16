import type { FastifyInstance } from 'fastify';
import { config } from '../../config.js';
import { User } from '../../db/models.js';
import { tokenHash, verifySession } from '../../utils/security.js';

type Req = { userId?: string };

/** Valida origem, sessão e usuário habilitado antes de cada rota protegida. */
export function registerAuthHook(app: FastifyInstance) {
  app.addHook('onRequest', async (req, reply) => {
    const path = req.url.split('?')[0];
    if (
      !path.startsWith('/api/') &&
      path !== '/ws' &&
      !path.startsWith('/docs') &&
      !path.startsWith('/documentation')
    )
      return;
    if (
      path === '/api/health' ||
      path === '/api/webhooks/waha' ||
      path === '/api/webhooks/uber' ||
      path.startsWith('/api/webhooks/mercado-pago/') ||
      (process.env.NODE_ENV !== 'production' &&
        (path.startsWith('/docs') || path.startsWith('/documentation')))
    )
      return;
    if (
      (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) || path === '/ws') &&
      !config.WEB_ORIGIN.includes(req.headers.origin || '')
    ) {
      reply.code(403).send({ error: 'Origem inválida' });
      return;
    }
    if (path === '/api/auth/login') return;
    const token = req.cookies.atendia;
    const userId = verifySession(token);
    if (!userId) {
      reply.code(401).send({ error: 'Não autenticado' });
      return;
    }
    const user = await User.findOne({
      _id: userId,
      enabled: true,
      sessionHashes: tokenHash(token!),
    }).select('_id');
    if (!user) {
      reply.code(401).send({ error: 'Não autenticado' });
      return;
    }
    (req as any as Req).userId = userId;
  });
}
