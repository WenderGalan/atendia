import type { FastifyInstance } from 'fastify';
import { schema } from '../openapi.js';
import { login, logout, me } from '../controllers/auth.controller.js';

export function registerAuthRoutes(app: FastifyInstance) {
  app.post(
    '/api/auth/login',
    { ...schema('Entrar', 'Auth'), config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    login,
  );
  app.post('/api/auth/logout', schema('Sair', 'Auth'), logout);
  app.get('/api/auth/me', schema('Conta atual', 'Auth'), me);
}
