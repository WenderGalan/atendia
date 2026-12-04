import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import { Order } from '../../src/db/models.js';

describe('modelo de pedido', () => {
  it('aceita pedido de simulação sem conversa associada', async () => {
    const order = new Order({
      userId: new mongoose.Types.ObjectId(),
      chatId: '__simulation__',
      draftId: 'draft-simulacao',
      origin: 'simulation',
      status: 'AWAITING_REVIEW',
      items: [{ description: 'Ração', quantity: '1' }],
      fulfillment: 'DELIVERY',
      summary: 'Itens: 1x Ração',
    });
    await expect(order.validate()).resolves.toBeUndefined();
    expect(order.conversationId).toBeUndefined();
  });

  it('grava a data/hora agendada como Date e serializa em ISO', async () => {
    const order = new Order({
      userId: new mongoose.Types.ObjectId(),
      chatId: '5511999999999@c.us',
      draftId: 'draft-data',
      status: 'AWAITING_REVIEW',
      items: [{ description: 'Ração', quantity: '1' }],
      fulfillment: 'PICKUP',
      scheduleText: 'amanhã às 18h',
      scheduledFor: '2026-12-05T18:00:00-04:00',
      summary: 'Itens: 1x Ração',
    });
    await expect(order.validate()).resolves.toBeUndefined();
    expect(order.scheduledFor).toBeInstanceOf(Date);
    expect(order.scheduledFor?.toISOString()).toBe('2026-12-05T22:00:00.000Z');
    expect(JSON.parse(JSON.stringify(order)).scheduledFor).toBe('2026-12-05T22:00:00.000Z');
  });

  it('continua aceitando pedido do WhatsApp com conversa', async () => {
    const conversationId = new mongoose.Types.ObjectId();
    const order = new Order({
      userId: new mongoose.Types.ObjectId(),
      conversationId,
      chatId: '5511999999999@c.us',
      draftId: 'draft-whatsapp',
      status: 'AWAITING_REVIEW',
      items: [{ description: 'Ração', quantity: '1' }],
      fulfillment: 'PICKUP',
      summary: 'Itens: 1x Ração',
    });
    await expect(order.validate()).resolves.toBeUndefined();
    expect(String(order.conversationId)).toBe(String(conversationId));
  });
});
