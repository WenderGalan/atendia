import type { FastifyInstance } from 'fastify';
import { schema } from '../openapi.js';
import {
  quoteDelivery,
  quoteOrderDelivery,
  requestOrderDelivery,
  cancelOrderDelivery,
  refreshOrderDelivery,
  createDelivery,
  searchGeocode,
  cancelDelivery,
  deleteDelivery,
  refreshDelivery,
  listDeliveries,
} from '../controllers/deliveries.controller.js';

export function registerDeliveriesRoutes(app: FastifyInstance) {
  app.post(
    '/api/delivery/quote',
    {
      ...schema('Cotar entrega', 'Deliveries'),
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    },
    quoteDelivery,
  );
  app.post(
    '/api/orders/:id/quote',
    {
      ...schema('Cotar entrega do pedido', 'Orders'),
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    },
    quoteOrderDelivery,
  );
  app.post(
    '/api/orders/:id/delivery',
    schema('Solicitar entrega', 'Deliveries'),
    requestOrderDelivery,
  );
  app.post(
    '/api/orders/:id/delivery/cancel',
    schema('Cancelar entrega do pedido', 'Deliveries'),
    cancelOrderDelivery,
  );
  app.post(
    '/api/orders/:id/delivery/refresh',
    schema('Atualizar entrega', 'Deliveries'),
    refreshOrderDelivery,
  );
  app.post('/api/deliveries', schema('Solicitar entrega avulsa', 'Deliveries'), createDelivery);
  app.get(
    '/api/geocode',
    {
      ...schema('Buscar endereços', 'Deliveries'),
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    searchGeocode,
  );
  app.post(
    '/api/deliveries/:id/cancel',
    schema('Cancelar entrega avulsa', 'Deliveries'),
    cancelDelivery,
  );
  app.delete('/api/deliveries/:id', schema('Excluir entrega avulsa', 'Deliveries'), deleteDelivery);
  app.post(
    '/api/deliveries/:id/refresh',
    schema('Atualizar entrega avulsa', 'Deliveries'),
    refreshDelivery,
  );
  app.get('/api/deliveries', schema('Listar entregas e cotações', 'Deliveries'), listDeliveries);
}
