import type { FastifyInstance } from 'fastify';
import { schema } from '../openapi.js';
import {
  listOrders,
  updateOrder,
  confirmOrder,
  confirmPayment,
  cancelOrder,
  completeOrder,
  deleteOrder,
} from '../controllers/orders.controller.js';

export function registerOrdersRoutes(app: FastifyInstance) {
  app.get('/api/orders', schema('Listar pedidos', 'Orders'), listOrders);
  app.patch('/api/orders/:id', schema('Editar pedido', 'Orders'), updateOrder);
  app.post('/api/orders/:id/confirm', schema('Confirmar pedido', 'Orders'), confirmOrder);
  app.post('/api/orders/:id/payment', schema('Confirmar pagamento', 'Orders'), confirmPayment);
  app.post('/api/orders/:id/cancel', schema('Cancelar pedido', 'Orders'), cancelOrder);
  app.post('/api/orders/:id/complete', schema('Finalizar pedido', 'Orders'), completeOrder);
  app.delete('/api/orders/:id', schema('Excluir pedido', 'Orders'), deleteOrder);
}
