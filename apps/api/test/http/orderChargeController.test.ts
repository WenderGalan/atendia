import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/db/models.js', () => ({
  Conversation: { findOne: vi.fn(), findOneAndUpdate: vi.fn() },
  MercadoPagoConnection: { findOne: vi.fn() },
  Order: { findOne: vi.fn(), findOneAndUpdate: vi.fn(), updateOne: vi.fn() },
  Payment: {
    exists: vi.fn(),
    findOne: vi.fn(),
    create: vi.fn(),
    deleteOne: vi.fn(),
    updateOne: vi.fn(),
  },
  userSettings: vi.fn(),
}));
vi.mock('../../src/services/engine.js', () => ({ emit: vi.fn(), send: vi.fn() }));
vi.mock('../../src/services/simulationChat.js', () => ({
  finishSimulationOrderReview: vi.fn(),
}));
vi.mock('../../src/services/payments.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/payments.js')>();
  return { ...actual, createPaymentLinkForCharge: vi.fn() };
});

import {
  Conversation,
  MercadoPagoConnection,
  Order,
  Payment,
  userSettings,
} from '../../src/db/models.js';
import { MercadoPagoError } from '../../src/integrations/mercadoPago.js';
import { send } from '../../src/services/engine.js';
import { createPaymentLinkForCharge } from '../../src/services/payments.js';
import { finishSimulationOrderReview } from '../../src/services/simulationChat.js';
import { confirmOrder } from '../../src/http/controllers/orders.controller.js';

const orderId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const order = {
  _id: orderId,
  chatId: '5511999999999@c.us',
  origin: 'whatsapp',
  fulfillment: 'PICKUP',
  orderValueCents: 0,
  deliveryFeeCents: 0,
  quote: null,
  contactName: 'Cliente',
  number: 1001,
};
const request = (body: Record<string, unknown>) =>
  ({
    userId: 'user-1',
    params: { id: orderId },
    body,
    log: { warn: vi.fn() },
  }) as any;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(Order.findOne).mockResolvedValue({ ...order } as any);
  vi.mocked(Order.findOneAndUpdate).mockResolvedValue({ ...order } as any);
  vi.mocked(Conversation.findOne).mockResolvedValue({
    _id: 'conversation-1',
    state: 'HUMAN',
  } as any);
  vi.mocked(userSettings).mockResolvedValue({
    mercadoPagoEnabled: true,
    mercadoPagoConnectionId: 'connection-1',
    orderConfirmedMessage: 'Pedido confirmado. Link: {{link_pagamento}}',
    mercadoPagoLinkExpiryMinutes: 1440,
    automaticReplyFooter: '',
  } as any);
  vi.mocked(MercadoPagoConnection.findOne).mockResolvedValue({
    _id: 'connection-1',
    accessToken: 'token',
    webhookSecret: 'secret',
  } as any);
  vi.mocked(Payment.findOne).mockResolvedValue(null);
  vi.mocked(Payment.create).mockResolvedValue({
    _id: 'payment-1',
    links: [],
    attempts: [],
    amountCents: 9000,
  } as any);
});

describe('cobrança na confirmação do pedido', () => {
  it('recusa cobrar sem o aviso ao cliente e sem sequer reservar o pedido', async () => {
    const reply = { code: vi.fn() };
    const result = await confirmOrder(
      request({ notify: false, chargeCustomer: true, orderValueCents: 9000 }),
      reply as any,
    );
    expect(reply.code).toHaveBeenCalledWith(400);
    expect(result).toMatchObject({ error: expect.stringMatching(/aviso ao cliente/) });
    expect(Order.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('falha do provedor não confirma o pedido nem envia mensagem', async () => {
    vi.mocked(createPaymentLinkForCharge).mockRejectedValue(
      new MercadoPagoError('O Mercado Pago demorou para responder. Tente novamente.', 504),
    );
    const reply = { code: vi.fn() };
    const result = await confirmOrder(
      request({ notify: true, chargeCustomer: true, orderValueCents: 9000 }),
      reply as any,
    );
    expect(reply.code).toHaveBeenCalledWith(504);
    expect(result).toMatchObject({ error: expect.stringMatching(/demorou/) });
    const confirmedUpdate = vi
      .mocked(Order.findOneAndUpdate)
      .mock.calls.find((call) => (call[1] as any)?.$set?.status === 'CONFIRMED');
    expect(confirmedUpdate).toBeUndefined();
    expect(send).not.toHaveBeenCalled();
    expect(Payment.deleteOne).toHaveBeenCalled();
  });

  it('gera o link e mostra a confirmação na conversa de simulação', async () => {
    const simulationOrder = {
      ...order,
      origin: 'simulation',
      chatId: '__simulation__',
      contactName: '',
    };
    vi.mocked(Order.findOne).mockResolvedValue({ ...simulationOrder } as any);
    vi.mocked(Conversation.findOne).mockResolvedValue(null);
    vi.mocked(Order.findOneAndUpdate)
      .mockResolvedValueOnce({ ...simulationOrder } as any)
      .mockResolvedValueOnce({
        ...simulationOrder,
        status: 'CONFIRMED',
        orderValueCents: 9000,
        totalCents: 9000,
      } as any);
    vi.mocked(createPaymentLinkForCharge).mockResolvedValue({
      checkoutUrl: 'https://mp.example/checkout',
    } as any);
    vi.mocked(finishSimulationOrderReview).mockResolvedValue(true);
    const payment = {
      _id: 'payment-1',
      links: [],
      attempts: [],
      amountCents: 9000,
    };
    vi.mocked(Payment.create).mockResolvedValue(payment as any);
    vi.mocked(Payment.findOne).mockResolvedValue({
      ...payment,
      lean: async () => payment,
    } as any);

    const reply = { code: vi.fn() };
    const result = await confirmOrder(
      request({ notify: true, chargeCustomer: true, orderValueCents: 9000 }),
      reply as any,
    );

    expect(result).toMatchObject({ noticeSent: true });
    expect(createPaymentLinkForCharge).toHaveBeenCalled();
    expect(finishSimulationOrderReview).toHaveBeenCalledWith(
      'user-1',
      {
        action: 'order-confirmed',
        body: expect.stringContaining('https://mp.example/checkout'),
      },
      { allowAi: true },
    );
    expect(send).not.toHaveBeenCalled();
  });
});
