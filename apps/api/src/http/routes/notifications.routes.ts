import type { FastifyInstance } from 'fastify';
import { schema } from '../openapi.js';
import {
  listNotifications,
  readAllNotifications,
  readNotification,
  clearNotifications,
  subscribeNotifications,
  unsubscribeNotifications,
  testNotification,
} from '../controllers/notifications.controller.js';

export function registerNotificationsRoutes(app: FastifyInstance) {
  app.get(
    '/api/notifications',
    schema('Status e últimas notificações', 'Notifications'),
    listNotifications,
  );
  app.post(
    '/api/notifications/read-all',
    schema('Marcar todas as notificações como lidas', 'Notifications'),
    readAllNotifications,
  );
  app.post(
    '/api/notifications/:id/read',
    schema('Marcar notificação como lida', 'Notifications'),
    readNotification,
  );
  app.delete(
    '/api/notifications',
    schema('Limpar central de notificações', 'Notifications'),
    clearNotifications,
  );
  app.post(
    '/api/notifications/subscribe',
    schema('Registrar dispositivo para notificações', 'Notifications'),
    subscribeNotifications,
  );
  app.post(
    '/api/notifications/unsubscribe',
    schema('Remover dispositivo das notificações', 'Notifications'),
    unsubscribeNotifications,
  );
  app.post(
    '/api/notifications/test',
    {
      ...schema('Enviar notificação de teste', 'Notifications'),
      config: { rateLimit: { max: 6, timeWindow: '1 minute' } },
    },
    testNotification,
  );
}
