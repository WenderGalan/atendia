import type { FastifyInstance } from 'fastify';
import { schema } from '../openapi.js';
import {
  getWhatsappSession,
  connectWhatsapp,
  disconnectWhatsapp,
  requestWhatsappCode,
  getWhatsappQr,
} from '../controllers/whatsapp.controller.js';

export function registerWhatsappRoutes(app: FastifyInstance) {
  app.get('/api/whatsapp/session', schema('Sessão WhatsApp', 'WhatsApp'), getWhatsappSession);
  app.post('/api/whatsapp/connect', schema('Conectar WhatsApp', 'WhatsApp'), connectWhatsapp);
  app.post(
    '/api/whatsapp/disconnect',
    schema('Desconectar WhatsApp', 'WhatsApp'),
    disconnectWhatsapp,
  );
  app.post(
    '/api/whatsapp/request-code',
    {
      ...schema('Solicitar código de pareamento', 'WhatsApp'),
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    },
    requestWhatsappCode,
  );
  app.get('/api/whatsapp/qr', schema('QR de conexão', 'WhatsApp'), getWhatsappQr);
}
