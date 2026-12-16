import type { FastifyInstance } from 'fastify';
import { registerHealthRoutes } from './health.routes.js';
import { registerAuthRoutes } from './auth.routes.js';
import { registerAccountRoutes } from './account.routes.js';
import { registerDashboardRoutes } from './dashboard.routes.js';
import { registerSettingsRoutes } from './settings.routes.js';
import { registerNotificationsRoutes } from './notifications.routes.js';
import { registerWhatsappRoutes } from './whatsapp.routes.js';
import { registerConversationsRoutes } from './conversations.routes.js';
import { registerOrdersRoutes } from './orders.routes.js';
import { registerDeliveriesRoutes } from './deliveries.routes.js';
import { registerKnowledgeRoutes } from './knowledge.routes.js';
import { registerCategoriesRoutes } from './categories.routes.js';
import { registerWebhooksRoutes } from './webhooks.routes.js';
import { registerSimulationRoutes } from './simulation.routes.js';
import { registerWebsocketRoutes } from './websocket.routes.js';
import { registerPaymentsRoutes } from './payments.routes.js';

export function registerRoutes(app: FastifyInstance) {
  registerHealthRoutes(app);
  registerAuthRoutes(app);
  registerAccountRoutes(app);
  registerDashboardRoutes(app);
  registerSettingsRoutes(app);
  registerSimulationRoutes(app);
  registerNotificationsRoutes(app);
  registerWhatsappRoutes(app);
  registerConversationsRoutes(app);
  registerOrdersRoutes(app);
  registerDeliveriesRoutes(app);
  registerPaymentsRoutes(app);
  registerKnowledgeRoutes(app);
  registerCategoriesRoutes(app);
  registerWebhooksRoutes(app);
  registerWebsocketRoutes(app);
}
