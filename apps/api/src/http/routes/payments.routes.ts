import type { FastifyInstance } from 'fastify';
import { schema } from '../openapi.js';
import {
  deletePayment,
  getPayment,
  listPayments,
  manualConfirmPayment,
  recheckPayment,
  reissuePaymentLink,
  resendPaymentConfirmation,
  resendPaymentLink,
  reverseManualPayment,
  testMercadoPago,
} from '../controllers/payments.controller.js';

export function registerPaymentsRoutes(app: FastifyInstance) {
  app.get('/api/payments', schema('Listar pagamentos', 'Payments'), listPayments);
  app.get('/api/payments/:id', schema('Detalhar pagamento', 'Payments'), getPayment);
  app.delete(
    '/api/payments/:id',
    {
      ...schema('Excluir cobrança', 'Payments'),
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    deletePayment,
  );
  app.post(
    '/api/payments/provider/test',
    {
      ...schema('Testar conexão com o Mercado Pago', 'Payments'),
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    testMercadoPago,
  );
  app.post(
    '/api/payments/:id/recheck',
    {
      ...schema('Verificar pagamento agora', 'Payments'),
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    recheckPayment,
  );
  app.post(
    '/api/payments/:id/reissue-link',
    {
      ...schema('Gerar novo link de pagamento', 'Payments'),
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    reissuePaymentLink,
  );
  app.post(
    '/api/payments/:id/resend-link',
    {
      ...schema('Reenviar confirmação com link', 'Payments'),
      config: { rateLimit: { max: 6, timeWindow: '1 minute' } },
    },
    resendPaymentLink,
  );
  app.post(
    '/api/payments/:id/resend-confirmation',
    {
      ...schema('Reenviar confirmação de pagamento', 'Payments'),
      config: { rateLimit: { max: 6, timeWindow: '1 minute' } },
    },
    resendPaymentConfirmation,
  );
  app.post(
    '/api/payments/:id/manual-confirm',
    {
      ...schema('Confirmar pagamento manualmente', 'Payments'),
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    manualConfirmPayment,
  );
  app.post(
    '/api/payments/:id/manual-reverse',
    {
      ...schema('Desfazer confirmação manual', 'Payments'),
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    reverseManualPayment,
  );
}
