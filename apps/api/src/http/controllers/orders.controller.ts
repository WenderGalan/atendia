import type { FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { config } from '../../config.js';
import {
  Conversation,
  MercadoPagoConnection,
  Order,
  Payment,
  userSettings,
} from '../../db/models.js';
import { emit, send } from '../../services/engine.js';
import {
  buildOrderCanceledMessage,
  buildOrderConfirmedMessage,
  buildOrderSearchFilter,
  buildOrderSummary,
  orderDeliveryFeeCents,
  orderPayableCents,
  orderUpdateSchema,
} from '../../services/orders.js';
import { withAutomaticFooter } from '../../utils/automaticFooter.js';
import { finishSimulationOrderReview } from '../../services/simulationChat.js';
import {
  createPaymentLinkForCharge,
  currentPaymentLink,
  paymentLinkIsOpen,
  paymentSummary,
  paymentSummariesForOrders,
} from '../../services/payments.js';
import { paymentIsEligibleForFulfillment } from '../../services/paymentSync.js';
import { MercadoPagoError } from '../../integrations/mercadoPago.js';
import { id, params } from '../context.js';

export async function listOrders(req: FastifyRequest) {
  const query = z
    .object({
      status: z.enum(['AWAITING_REVIEW', 'CONFIRMED', 'COMPLETED', 'CANCELED']).optional(),
      search: z.string().max(100).optional(),
      cursor: z.coerce.number().int().min(0).default(0),
    })
    .parse(req.query);
  const filter: any = { userId: id(req) };
  if (query.status) filter.status = query.status;
  const searchFilter = buildOrderSearchFilter(query.search);
  if (searchFilter) Object.assign(filter, searchFilter);
  const pageSize = 10;
  const rawItems = await Order.find(filter)
    .sort({ createdAt: -1 })
    .skip(query.cursor)
    .limit(pageSize + 1)
    .lean();
  const hasMore = rawItems.length > pageSize;
  const pageItems = rawItems.slice(0, pageSize);
  const missingNames = pageItems.filter((order) => !order.contactName).map((order) => order.chatId);
  const names = missingNames.length
    ? await Conversation.find({ userId: id(req), chatId: { $in: missingNames } })
        .select('chatId contactName')
        .lean()
    : [];
  const nameMap = new Map(names.map((item) => [item.chatId, item.contactName || '']));
  const paymentMap = await paymentSummariesForOrders(id(req), pageItems);
  const items = pageItems.map((order) => ({
    ...order,
    contactName: order.contactName || nameMap.get(order.chatId) || '',
    summary: buildOrderSummary(order as any, { timeZone: config.BUSINESS_TIME_ZONE }),
    payment: paymentMap.get(String(order._id)) || null,
  }));
  return { items, nextCursor: hasMore ? query.cursor + pageSize : null };
}

export async function updateOrder(req: FastifyRequest, reply: FastifyReply) {
  const orderId = params(req);
  if (!mongoose.isValidObjectId(orderId)) {
    reply.code(404);
    return { error: 'Pedido não encontrado' };
  }
  const data = orderUpdateSchema.parse(req.body);
  const order = await Order.findOne({
    _id: orderId,
    userId: id(req),
    status: 'AWAITING_REVIEW',
  });
  if (!order) {
    reply.code(409);
    return { error: 'Pedido não encontrado ou já revisado' };
  }
  if (data.scheduleText !== order.scheduleText) {
    order.set('scheduledFor', null);
    order.set('scheduledAlertedFor', null);
  }
  order.set({
    items: data.items,
    fulfillment: data.fulfillment,
    address: data.address,
    scheduleText: data.scheduleText,
    notes: data.notes,
  });
  order.summary = buildOrderSummary(order, { timeZone: config.BUSINESS_TIME_ZONE });
  order.set('quote', undefined);
  await order.save();
  emit(id(req), 'order.updated', order);
  return order;
}

export async function confirmOrder(req: FastifyRequest, reply: FastifyReply) {
  const orderId = params(req);
  if (!mongoose.isValidObjectId(orderId)) {
    reply.code(404);
    return { error: 'Pedido não encontrado' };
  }
  const { notify, orderValueCents, paymentConfirmed, waiveDeliveryFee, chargeCustomer } = z
    .object({
      notify: z.boolean().default(true),
      orderValueCents: z.number().int().min(0).max(100_000_000).optional(),
      paymentConfirmed: z.boolean().default(false),
      waiveDeliveryFee: z.boolean().default(false),
      chargeCustomer: z.boolean().default(false),
    })
    .parse(req.body ?? {});
  if (chargeCustomer && !notify) {
    reply.code(400);
    return { error: 'Para cobrar pelo Mercado Pago, mantenha o aviso ao cliente marcado.' };
  }
  if (chargeCustomer && paymentConfirmed) {
    reply.code(400);
    return {
      error: 'Escolha entre confirmar o pagamento manualmente ou cobrar pelo Mercado Pago.',
    };
  }
  const lockToken = randomUUID();
  const locked = await Order.findOneAndUpdate(
    {
      _id: orderId,
      userId: id(req),
      status: 'AWAITING_REVIEW',
      $or: [
        { confirmationLockedUntil: { $exists: false } },
        { confirmationLockedUntil: null },
        { confirmationLockedUntil: { $lt: new Date() } },
      ],
    },
    {
      $set: {
        confirmationLockToken: lockToken,
        confirmationLockedUntil: new Date(Date.now() + 120_000),
      },
    },
    { new: true },
  );
  if (!locked) {
    reply.code(409);
    return { error: 'O pedido não está disponível ou já está sendo confirmado.' };
  }
  try {
    const existing = await Order.findOne({
      _id: orderId,
      userId: id(req),
      status: 'AWAITING_REVIEW',
    });
    if (!existing) {
      reply.code(409);
      return { error: 'Pedido não encontrado ou já revisado' };
    }
    const value = orderValueCents ?? existing.orderValueCents ?? 0;
    const deliveryFeeWaived = !!waiveDeliveryFee && existing.fulfillment === 'DELIVERY';
    const deliveryFee =
      existing.fulfillment === 'DELIVERY' && !deliveryFeeWaived ? existing.quote?.feeCents || 0 : 0;
    const total = orderPayableCents(value, deliveryFee);
    if (paymentConfirmed && total <= 0) {
      reply.code(400);
      return { error: 'Informe o valor do pedido antes de marcar o pagamento.' };
    }
    if (chargeCustomer && total <= 0) {
      reply.code(400);
      return { error: 'Informe o valor do pedido antes de gerar a cobrança.' };
    }
    const settings = await userSettings(id(req));
    const conversation = await Conversation.findOne({
      userId: id(req),
      chatId: existing.chatId,
    });
    let charge: any = null;
    let checkoutUrl = '';
    if (chargeCustomer) {
      if (!settings.mercadoPagoEnabled || !settings.mercadoPagoConnectionId) {
        reply.code(409);
        return {
          error: 'Ative o pagamento pelo Mercado Pago nas configurações antes de cobrar.',
        };
      }
      if (!/\{\{\s*link_pagamento\s*\}\}/i.test(String(settings.orderConfirmedMessage || ''))) {
        reply.code(409);
        return {
          error: 'Adicione a variável Link de pagamento à mensagem ao confirmar o pedido.',
        };
      }
      if (
        existing.origin !== 'simulation' &&
        (!conversation || conversation.state === 'AI' || existing.chatId.startsWith('__'))
      ) {
        reply.code(409);
        return {
          error: 'Assuma uma conversa real do WhatsApp antes de enviar uma cobrança.',
        };
      }
      const connection = await MercadoPagoConnection.findOne({
        _id: settings.mercadoPagoConnectionId,
        userId: id(req),
      });
      if (!connection) {
        reply.code(409);
        return { error: 'Complete a configuração do Mercado Pago antes de gerar cobranças.' };
      }
      charge = await Payment.findOne({ userId: id(req), orderId: existing._id });
      if (charge && Number(charge.amountCents) !== total) {
        await Payment.deleteOne({ _id: charge._id, userId: id(req) });
        charge = null;
      }
      if (!charge) {
        charge = await Payment.create({
          userId: id(req),
          orderId: existing._id,
          orderNumber: existing.number,
          chatId: existing.chatId,
          contactName: existing.contactName || '',
          connectionId: connection._id,
          orderValueCents: value,
          deliveryFeeCents: deliveryFee,
          deliveryFeeWaived,
          amountCents: total,
          state: 'awaiting',
          providerState: 'awaiting',
        });
      }
      let link = currentPaymentLink(charge);
      if (!link || !paymentLinkIsOpen(link)) {
        try {
          link = await createPaymentLinkForCharge({
            payment: charge,
            connection,
            expiresAt: new Date(Date.now() + settings.mercadoPagoLinkExpiryMinutes * 60_000),
          });
        } catch (err) {
          if (!charge.links?.length && !charge.attempts?.length)
            await Payment.deleteOne({ _id: charge._id, userId: id(req) });
          if (err instanceof MercadoPagoError) {
            reply.code(err.status);
            return { error: err.message };
          }
          throw err;
        }
      }
      checkoutUrl = link.checkoutUrl;
    } else if (await Payment.exists({ userId: id(req), orderId: existing._id })) {
      reply.code(409);
      return {
        error:
          'Este pedido já tem uma cobrança do Mercado Pago preparada. Use a opção de cobrar ao confirmar.',
      };
    }
    const order = await Order.findOneAndUpdate(
      {
        _id: orderId,
        userId: id(req),
        status: 'AWAITING_REVIEW',
        confirmationLockToken: lockToken,
      },
      {
        $set: {
          status: 'CONFIRMED',
          confirmedAt: new Date(),
          orderValueCents: value,
          deliveryFeeCents: deliveryFee,
          deliveryFeeWaived,
          totalCents: total,
          ...(paymentConfirmed
            ? { paymentConfirmedAt: existing.paymentConfirmedAt || new Date() }
            : {}),
        },
        $unset: { confirmationLockToken: '', confirmationLockedUntil: '' },
      },
      { new: true },
    );
    if (!order) {
      reply.code(409);
      return { error: 'Pedido não encontrado ou já revisado' };
    }
    let noticeSent = true;
    if (order.origin === 'simulation') {
      let body = '';
      if (notify && settings.orderConfirmedMessage?.trim())
        body = withAutomaticFooter(
          buildOrderConfirmedMessage(
            settings.orderConfirmedMessage,
            order.orderValueCents || 0,
            order.deliveryFeeCents || 0,
            { deliveryFeeWaived: order.deliveryFeeWaived, paymentLink: checkoutUrl },
          ),
          settings.automaticReplyFooter,
        );
      const sent = await finishSimulationOrderReview(
        id(req),
        notify && body ? { body, action: 'order-confirmed' } : null,
        { allowAi: !!charge },
      );
      if (notify) noticeSent = sent;
    } else if (notify) {
      if (!settings.orderConfirmedMessage?.trim() || !conversation || conversation.state === 'AI')
        noticeSent = false;
      else
        try {
          if (charge) {
            await Payment.updateOne(
              { _id: charge._id, userId: id(req) },
              { $set: { linkDeliveryStatus: 'sending', linkDeliveryAt: new Date() } },
            );
          }
          await send(
            id(req),
            order.chatId,
            withAutomaticFooter(
              buildOrderConfirmedMessage(
                settings.orderConfirmedMessage,
                order.orderValueCents || 0,
                order.deliveryFeeCents || 0,
                { deliveryFeeWaived: order.deliveryFeeWaived, paymentLink: checkoutUrl },
              ),
              settings.automaticReplyFooter,
            ),
          );
          if (charge)
            await Payment.updateOne(
              { _id: charge._id, userId: id(req) },
              {
                $set: {
                  linkDeliveryStatus: 'sent',
                  linkDeliveryError: '',
                },
              },
            );
        } catch (error) {
          req.log.warn(
            { err: error, orderId: String(order._id) },
            'Order confirmation notice could not be sent',
          );
          noticeSent = false;
          if (charge)
            await Payment.updateOne(
              { _id: charge._id, userId: id(req) },
              {
                $set: {
                  linkDeliveryStatus: 'failed',
                  linkDeliveryError: 'Não foi possível enviar a confirmação pelo WhatsApp.',
                },
              },
            );
        }
    }
    if (charge && !noticeSent) {
      await Payment.updateOne(
        { _id: charge._id, userId: id(req) },
        {
          $set: {
            linkDeliveryStatus: 'failed',
            linkDeliveryError: 'Não foi possível enviar a confirmação pelo WhatsApp.',
          },
        },
      );
    }
    if (charge && noticeSent && order.origin === 'simulation') {
      await Payment.updateOne(
        { _id: charge._id, userId: id(req) },
        {
          $set: {
            linkDeliveryStatus: 'sent',
            linkDeliveryError: '',
          },
        },
      );
    }
    if (conversation?.state === 'WAITING_HUMAN') {
      const resumed = await Conversation.findOneAndUpdate(
        { _id: conversation._id, userId: id(req), state: 'WAITING_HUMAN' },
        {
          $set: {
            state: 'AI',
            handoffReason: '',
            inactivityStage: 'none',
            warningDueAt: null,
            closeDueAt: null,
            attendantWaitingSince: null,
            attendantAlertedAt: null,
          },
          $inc: { conversationVersion: 1 },
        },
        { new: true },
      );
      if (resumed) emit(id(req), 'conversation.updated', resumed);
    }
    emit(id(req), 'order.updated', order);
    if (charge) emit(id(req), 'payment.updated', { id: String(charge._id) });
    return {
      order,
      noticeSent,
      payment: charge ? paymentSummary(charge) : null,
    };
  } finally {
    await Order.updateOne(
      { _id: orderId, userId: id(req), confirmationLockToken: lockToken },
      { $unset: { confirmationLockToken: '', confirmationLockedUntil: '' } },
    );
  }
}

export async function confirmPayment(req: FastifyRequest, reply: FastifyReply) {
  const orderId = params(req);
  if (!mongoose.isValidObjectId(orderId)) {
    reply.code(404);
    return { error: 'Pedido não encontrado' };
  }
  const { orderValueCents } = z
    .object({ orderValueCents: z.number().int().min(0).max(100_000_000) })
    .parse(req.body ?? {});
  const order = await Order.findOne({ _id: orderId, userId: id(req), status: 'CONFIRMED' });
  if (!order) {
    reply.code(409);
    return { error: 'Pedido não encontrado ou ainda não confirmado' };
  }
  if (await Payment.exists({ userId: id(req), orderId: order._id })) {
    reply.code(409);
    return {
      error: 'Este pedido tem cobrança do Mercado Pago. Resolva o pagamento na página Pagamentos.',
    };
  }
  const deliveryFee = orderDeliveryFeeCents(order);
  const total = orderPayableCents(orderValueCents, deliveryFee);
  if (total <= 0) {
    reply.code(400);
    return { error: 'Informe o valor do pedido antes de marcar o pagamento.' };
  }
  order.orderValueCents = orderValueCents;
  order.deliveryFeeCents = deliveryFee;
  order.totalCents = total;
  order.paymentConfirmedAt = new Date();
  await order.save();
  emit(id(req), 'order.updated', order);
  return { order };
}

export async function cancelOrder(req: FastifyRequest, reply: FastifyReply) {
  const orderId = params(req);
  if (!mongoose.isValidObjectId(orderId)) {
    reply.code(404);
    return { error: 'Pedido não encontrado' };
  }
  const { notify, reason } = z
    .object({
      notify: z.boolean().default(true),
      reason: z.string().trim().max(500).default(''),
    })
    .parse(req.body ?? {});
  const order = await Order.findOneAndUpdate(
    { _id: orderId, userId: id(req), status: 'AWAITING_REVIEW' },
    { $set: { status: 'CANCELED', canceledAt: new Date(), cancelReason: reason } },
    { new: true },
  );
  if (!order) {
    reply.code(409);
    return { error: 'Pedido não encontrado ou já revisado' };
  }
  const conversation = await Conversation.findOne({ userId: id(req), chatId: order.chatId });
  let noticeSent = true;
  if (order.origin === 'simulation') {
    let body = '';
    if (notify) {
      const settings = await userSettings(id(req));
      const message = buildOrderCanceledMessage(settings.orderCanceledMessage, reason);
      if (message) body = withAutomaticFooter(message, settings.automaticReplyFooter);
    }
    const sent = await finishSimulationOrderReview(
      id(req),
      notify && body ? { body, action: 'order-canceled' } : null,
    );
    if (notify) noticeSent = sent;
  } else if (notify) {
    const settings = await userSettings(id(req));
    const message = buildOrderCanceledMessage(settings.orderCanceledMessage, reason);
    if (!message || !conversation || conversation.state === 'AI') noticeSent = false;
    else
      try {
        await send(
          id(req),
          order.chatId,
          withAutomaticFooter(message, settings.automaticReplyFooter),
        );
      } catch (error) {
        req.log.warn(
          { err: error, orderId: String(order._id) },
          'Order cancellation notice could not be sent',
        );
        noticeSent = false;
      }
  }
  if (conversation?.state === 'WAITING_HUMAN') {
    const resumed = await Conversation.findOneAndUpdate(
      { _id: conversation._id, userId: id(req), state: 'WAITING_HUMAN' },
      {
        $set: {
          state: 'AI',
          handoffReason: '',
          inactivityStage: 'none',
          warningDueAt: null,
          closeDueAt: null,
          attendantWaitingSince: null,
          attendantAlertedAt: null,
        },
        $inc: { conversationVersion: 1 },
      },
      { new: true },
    );
    if (resumed) emit(id(req), 'conversation.updated', resumed);
  }
  emit(id(req), 'order.updated', order);
  return { order, noticeSent };
}

export async function completeOrder(req: FastifyRequest, reply: FastifyReply) {
  const orderId = params(req);
  if (!mongoose.isValidObjectId(orderId)) {
    reply.code(404);
    return { error: 'Pedido não encontrado' };
  }
  const existing = await Order.findOne({
    _id: orderId,
    userId: id(req),
    status: 'CONFIRMED',
  });
  if (!existing) {
    reply.code(409);
    return { error: 'Pedido não encontrado ou ainda não confirmado' };
  }
  const deliveryStarted =
    existing.fulfillment === 'DELIVERY' &&
    !!existing.delivery &&
    !['canceled'].includes(existing.delivery.status);
  if (!deliveryStarted && !(await paymentIsEligibleForFulfillment(id(req), existing))) {
    reply.code(409);
    return { error: 'Confirme o pagamento antes de concluir o atendimento.' };
  }
  const order = await Order.findOneAndUpdate(
    { _id: existing._id, userId: id(req), status: 'CONFIRMED' },
    { $set: { status: 'COMPLETED', completedAt: new Date() } },
    { new: true },
  );
  if (!order) {
    reply.code(409);
    return { error: 'Pedido não encontrado ou ainda não confirmado' };
  }
  emit(id(req), 'order.updated', order);
  return { order };
}

export async function deleteOrder(req: FastifyRequest, reply: FastifyReply) {
  const orderId = params(req);
  if (!mongoose.isValidObjectId(orderId)) {
    reply.code(404);
    return { error: 'Pedido não encontrado' };
  }
  const order = await Order.findOneAndDelete({
    _id: orderId,
    userId: id(req),
    status: { $in: ['CONFIRMED', 'COMPLETED', 'CANCELED'] },
  });
  if (!order) {
    reply.code(409);
    return { error: 'Pedido não encontrado ou ainda aguardando revisão' };
  }
  emit(id(req), 'order.deleted', { _id: order._id, chatId: order.chatId });
  return { ok: true };
}
