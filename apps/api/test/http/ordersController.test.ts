import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/db/models.js', () => ({
  Conversation: { findOne: vi.fn(), findOneAndUpdate: vi.fn() },
  Order: { findOne: vi.fn(), findOneAndUpdate: vi.fn(), updateOne: vi.fn() },
  Payment: { exists: vi.fn(), findOne: vi.fn() },
  MercadoPagoConnection: { findOne: vi.fn() },
  userSettings: vi.fn(),
}));
vi.mock('../../src/services/engine.js', () => ({ emit: vi.fn(), send: vi.fn() }));
vi.mock('../../src/services/simulationChat.js', () => ({
  finishSimulationOrderReview: vi.fn(),
}));

import { Conversation, Order, Payment, userSettings } from '../../src/db/models.js';
import { send } from '../../src/services/engine.js';
import { finishSimulationOrderReview } from '../../src/services/simulationChat.js';
import { cancelOrder, confirmOrder } from '../../src/http/controllers/orders.controller.js';

const orderId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const chatId = '5511999999999@c.us';
const existingOrder = {
  _id: orderId,
  chatId,
  fulfillment: 'DELIVERY',
  quote: { feeCents: 1850 },
  orderValueCents: 0,
  paymentConfirmedAt: null,
};
const confirmedOrder = {
  ...existingOrder,
  status: 'CONFIRMED',
  orderValueCents: 9000,
  totalCents: 9000,
  deliveryFeeCents: 0,
  deliveryFeeWaived: true,
};
const confirmRequest = (body: Record<string, unknown>) =>
  ({
    userId: 'user-1',
    params: { id: orderId },
    body,
    log: { warn: vi.fn() },
  }) as any;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(Order.findOne).mockResolvedValue({ ...existingOrder } as any);
  vi.mocked(Order.findOneAndUpdate).mockResolvedValue({ ...confirmedOrder } as any);
  vi.mocked(Payment.exists).mockResolvedValue(false as any);
  vi.mocked(Conversation.findOne).mockResolvedValue({
    _id: 'conversation-1',
    state: 'HUMAN',
  } as any);
  vi.mocked(userSettings).mockResolvedValue({
    orderConfirmedMessage: 'Entrega: {{entrega}} | Total: {{total}}',
    automaticReplyFooter: '',
  } as any);
  vi.mocked(finishSimulationOrderReview).mockResolvedValue(true);
});

describe('confirmação de pedido com entrega isenta', () => {
  it('zera a entrega no total e avisa o cliente que ela é isenta', async () => {
    const result = await confirmOrder(
      confirmRequest({
        notify: true,
        orderValueCents: 9000,
        paymentConfirmed: false,
        waiveDeliveryFee: true,
      }),
      { code: vi.fn() } as any,
    );

    expect(result).toMatchObject({ noticeSent: true });
    const update = vi
      .mocked(Order.findOneAndUpdate)
      .mock.calls.map((call) => call[1] as any)
      .find((candidate) => candidate?.$set?.status === 'CONFIRMED');
    expect(update.$set).toMatchObject({
      status: 'CONFIRMED',
      orderValueCents: 9000,
      deliveryFeeCents: 0,
      deliveryFeeWaived: true,
      totalCents: 9000,
    });
    expect(vi.mocked(send).mock.calls[0]?.[2]).toMatch(/^Entrega: gratuito \| Total: R\$\s90,00$/);
  });

  it('mantém a cobrança normal da entrega quando não há isenção', async () => {
    vi.mocked(Order.findOneAndUpdate).mockResolvedValue({
      ...confirmedOrder,
      deliveryFeeCents: 1850,
      deliveryFeeWaived: false,
      totalCents: 10850,
    } as any);

    await confirmOrder(
      confirmRequest({
        notify: true,
        orderValueCents: 9000,
        paymentConfirmed: false,
        waiveDeliveryFee: false,
      }),
      { code: vi.fn() } as any,
    );

    const update = vi
      .mocked(Order.findOneAndUpdate)
      .mock.calls.map((call) => call[1] as any)
      .find((candidate) => candidate?.$set?.status === 'CONFIRMED');
    expect(update.$set).toMatchObject({
      deliveryFeeCents: 1850,
      deliveryFeeWaived: false,
      totalCents: 10850,
    });
    expect(vi.mocked(send).mock.calls[0]?.[2]).toMatch(
      /^Entrega: R\$\s18,50 \| Total: R\$\s108,50$/,
    );
  });
});

describe('pedidos da simulação', () => {
  const simulationOrder = {
    ...existingOrder,
    origin: 'simulation',
    chatId: '__simulation__',
    orderValueCents: 9000,
    deliveryFeeCents: 0,
    deliveryFeeWaived: true,
  };
  const request = (body: Record<string, unknown>) => confirmRequest(body);

  beforeEach(() => {
    vi.mocked(Order.findOne).mockResolvedValue({
      ...simulationOrder,
      status: 'AWAITING_REVIEW',
    } as any);
    vi.mocked(Order.findOneAndUpdate).mockResolvedValue({
      ...simulationOrder,
      status: 'CONFIRMED',
    } as any);
    vi.mocked(Conversation.findOne).mockResolvedValue(null);
  });

  it('exibe o aviso de confirmação no chat da simulação sem enviar WhatsApp', async () => {
    const result = await confirmOrder(
      request({
        notify: true,
        orderValueCents: 9000,
        paymentConfirmed: false,
        waiveDeliveryFee: true,
      }),
      { code: vi.fn() } as any,
    );

    expect(result).toMatchObject({ noticeSent: true });
    expect(finishSimulationOrderReview).toHaveBeenCalledWith(
      'user-1',
      {
        action: 'order-confirmed',
        body: expect.stringMatching(/^Entrega: gratuito \| Total: R\$\s90,00$/),
      },
      { allowAi: false },
    );
    expect(send).not.toHaveBeenCalled();
  });

  it('confirma sem aviso e devolve a simulação para a IA', async () => {
    const result = await confirmOrder(
      request({
        notify: false,
        orderValueCents: 9000,
        paymentConfirmed: false,
        waiveDeliveryFee: true,
      }),
      { code: vi.fn() } as any,
    );

    expect(result).toMatchObject({ noticeSent: true });
    expect(finishSimulationOrderReview).toHaveBeenCalledWith('user-1', null, { allowAi: false });
  });

  it('exibe o aviso de cancelamento no chat da simulação', async () => {
    vi.mocked(Order.findOneAndUpdate).mockResolvedValue({
      ...simulationOrder,
      status: 'CANCELED',
      cancelReason: 'Sem estoque',
    } as any);
    vi.mocked(userSettings).mockResolvedValue({
      orderCanceledMessage: 'Cancelado: {{motivo}}',
      automaticReplyFooter: '',
    } as any);

    const result = await cancelOrder(
      {
        userId: 'user-1',
        params: { id: orderId },
        body: { notify: true, reason: 'Sem estoque' },
        log: { warn: vi.fn() },
      } as any,
      { code: vi.fn() } as any,
    );

    expect(result).toMatchObject({ noticeSent: true });
    expect(finishSimulationOrderReview).toHaveBeenCalledWith('user-1', {
      action: 'order-canceled',
      body: 'Cancelado: Sem estoque',
    });
    expect(send).not.toHaveBeenCalled();
  });
});
