import type { FastifyInstance } from 'fastify';
import { schema } from '../openapi.js';
import { home, dashboard } from '../controllers/dashboard.controller.js';

export function registerDashboardRoutes(app: FastifyInstance) {
  app.get('/api/home', schema('Resumo operacional da tela Início', 'Dashboard'), home);
  app.get(
    '/api/dashboard',
    schema('Indicadores das telas Início e Resultados', 'Dashboard'),
    dashboard,
  );
}
