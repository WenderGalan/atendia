import type { FastifyInstance } from 'fastify';
import { schema } from '../openapi.js';
import { uberWebhook, wahaWebhook } from '../controllers/webhooks.controller.js';

export function registerWebhooksRoutes(app: FastifyInstance) {
  app.post(
    '/api/webhooks/uber',
    {
      ...schema('Webhook Uber Direct', 'Deliveries'),
      config: { rateLimit: false },
      logLevel: 'warn',
    },
    uberWebhook,
  );
  app.post(
    '/api/webhooks/waha',
    {
      ...schema('Webhook interno WAHA', 'Internal'),
      config: { rateLimit: false },
      logLevel: 'warn',
    },
    wahaWebhook,
  );
}
