import { describe, expect, it } from 'vitest';
import {
  applyProviderPayment,
  derivePaymentState,
  fulfillmentPaymentSatisfied,
  normalizeMercadoPagoPayment,
  paymentIsSettled,
  paymentCanBeDeleted,
  paymentLinkIsOpen,
  renderPaymentApprovedMessage,
  syncPaymentState,
} from '../../src/services/payments.js';
import { buildOrderConfirmedMessage } from '../../src/services/orders.js';

const approved = (amountCents = 13500) => ({
  id: '123',
  status: 'approved',
  transaction_amount: amountCents / 100,
  currency_id: 'BRL',
  external_reference: 'payment-id',
  collector_id: 'account-id',
  date_approved: '2026-01-01T12:00:00.000Z',
});
const normalized = (status = 'approved', amountCents = 13500) => ({
  ...normalizeMercadoPagoPayment({ ...approved(amountCents), status }),
});

describe('regras de pagamento', () => {
  it('só considera pago um valor aprovado, igual ao esperado', () => {
    expect(paymentIsSettled(derivePaymentState([], 13500).state)).toBe(false);
    expect(paymentIsSettled(derivePaymentState([normalized()], 13500).state)).toBe(true);
    expect(derivePaymentState([normalized('approved', 13000)], 13500).state).toBe('review');
    expect(derivePaymentState([normalized(), normalized()], 13500).state).toBe('review');
    expect(derivePaymentState([normalized('pending')], 13500).state).toBe('processing');
  });

  it('um estorno ou contestação deixa de liberar o pedido', () => {
    expect(derivePaymentState([normalized('refunded')], 13500).state).toBe('refunded');
    expect(derivePaymentState([normalized('charged_back')], 13500).state).toBe('charged_back');
  });

  it('registra a tentativa uma vez e recalcula a situação financeira', () => {
    const payment: any = {
      amountCents: 13500,
      currency: 'BRL',
      state: 'awaiting',
      attempts: [],
      links: [],
    };
    const first = applyProviderPayment(payment, approved(), { accountId: 'account-id' });
    expect(first.changed).toBe(true);
    expect(payment.state).toBe('paid');
    const second = applyProviderPayment(payment, approved(), { accountId: 'account-id' });
    expect(second.changed).toBe(false);
    expect(payment.attempts).toHaveLength(1);
  });

  it('um pagamento de outra conta é recusado', () => {
    expect(() =>
      applyProviderPayment(
        { amountCents: 13500, currency: 'BRL', attempts: [], links: [] },
        { ...approved(), collector_id: 'outra-conta' },
        { accountId: 'account-id' },
      ),
    ).toThrow('outra conta');
  });

  it('confirmação manual não altera as tentativas do provedor', () => {
    const payment: any = {
      amountCents: 13500,
      state: 'awaiting',
      providerState: 'awaiting',
      attempts: [],
      links: [],
      manualResolution: { active: true },
    };
    syncPaymentState(payment);
    expect(payment.providerState).toBe('awaiting');
    expect(payment.state).toBe('paid_manual');
    expect(payment.attempts).toHaveLength(0);
    expect(fulfillmentPaymentSatisfied({ paymentConfirmedAt: null }, payment)).toBe(true);
  });

  it('expiracao local só vale enquanto o provedor não informou pagamento', () => {
    const payment: any = {
      amountCents: 13500,
      state: 'awaiting',
      attempts: [],
      links: [{ expiresAt: new Date('2020-01-01'), closedAt: null }],
    };
    syncPaymentState(payment);
    expect(payment.state).toBe('expired');
    expect(paymentLinkIsOpen(payment.links[0])).toBe(false);
  });

  it('mantém a confirmação manual de pedidos sem cobrança do provedor', () => {
    expect(fulfillmentPaymentSatisfied({ paymentConfirmedAt: new Date() }, null)).toBe(true);
    expect(fulfillmentPaymentSatisfied({ paymentConfirmedAt: null }, null)).toBe(false);
    expect(fulfillmentPaymentSatisfied({}, { state: 'processing' })).toBe(false);
    expect(fulfillmentPaymentSatisfied({}, { state: 'paid' })).toBe(true);
  });

  it('permite excluir cobranças não pagas e pagas apenas em ambiente de teste', () => {
    expect(paymentCanBeDeleted('awaiting')).toBe(true);
    expect(paymentCanBeDeleted('expired')).toBe(true);
    expect(paymentCanBeDeleted('paid')).toBe(false);
    expect(paymentCanBeDeleted('paid_manual')).toBe(false);
    expect(paymentCanBeDeleted('processing')).toBe(false);
    expect(paymentCanBeDeleted('review')).toBe(false);
    expect(paymentCanBeDeleted('paid', true)).toBe(true);
    expect(paymentCanBeDeleted('paid_manual', true)).toBe(true);
    expect(paymentCanBeDeleted('processing', true)).toBe(false);
    expect(paymentCanBeDeleted('review', true)).toBe(false);
    expect(paymentCanBeDeleted('refunded', true)).toBe(false);
    expect(paymentCanBeDeleted('charged_back', true)).toBe(false);
  });

  it('renderiza link somente quando a cobrança existe e remove a linha vazia', () => {
    const template = 'Pedido confirmado.\nLink: {{link_pagamento}}\nObrigado.';
    expect(
      buildOrderConfirmedMessage(template, 12000, 1500, {
        paymentLink: 'https://mp.example/link',
      }),
    ).toContain('https://mp.example/link');
    const without = buildOrderConfirmedMessage(template, 12000, 1500);
    expect(without).not.toContain('{{');
    expect(without).not.toContain('Link:');
    expect(without).toContain('Pedido confirmado.\nObrigado.');
  });

  it('formata a mensagem de pagamento confirmado sem dados técnicos', () => {
    expect(
      renderPaymentApprovedMessage('Pedido #{{numero_pedido}}: {{valor}}', {
        orderNumber: 1042,
        orderId: 'id',
        amountCents: 13500,
      }).replace(/\u00a0/g, ' '),
    ).toBe('Pedido #1042: R$ 135,00');
  });
});
