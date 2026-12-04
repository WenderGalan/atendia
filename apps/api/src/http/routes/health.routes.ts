import type { FastifyInstance } from 'fastify';
import { schema } from '../openapi.js';
import { health } from '../controllers/health.controller.js';

export function registerHealthRoutes(app: FastifyInstance) {
  app.get('/api/health', schema('Saúde da API e dependências', 'System'), health);
}
