import type { FastifyReply, FastifyRequest } from 'fastify';
import mongoose from 'mongoose';
import { z } from 'zod';
import { config } from '../../config.js';
import { Conversation, Order, userSettings } from '../../db/models.js';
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
  const items = pageItems.map((order) => ({
    ...order,
    contactName: order.contactName || nameMap.get(order.chatId) || '',
    summary: buildOrderSummary(order as any, { timeZone: config.BUSINESS_TIME_ZONE }),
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
  const { notify, orderValueCents, paymentConfirmed, waiveDeliveryFee } = z
    .object({
      notify: z.boolean().default(true),
      orderValueCents: z.number().int().min(0).max(100_000_000).optional(),
      paymentConfirmed: z.boolean().default(false),
      waiveDeliveryFee: z.boolean().default(false),
    })
    .parse(req.body ?? {});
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
  const order = await Order.findOneAndUpdate(
    { _id: orderId, userId: id(req), status: 'AWAITING_REVIEW' },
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
    },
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
      if (settings.orderConfirmedMessage?.trim())
        body = withAutomaticFooter(
          buildOrderConfirmedMessage(
            settings.orderConfirmedMessage,
            order.orderValueCents || 0,
            order.deliveryFeeCents || 0,
            { deliveryFeeWaived: order.deliveryFeeWaived },
          ),
          settings.automaticReplyFooter,
        );
    }
    const sent = await finishSimulationOrderReview(
      id(req),
      notify && body ? { body, action: 'order-confirmed' } : null,
    );
    if (notify) noticeSent = sent;
  } else if (notify) {
    const settings = await userSettings(id(req));
    if (!settings.orderConfirmedMessage?.trim() || !conversation || conversation.state === 'AI')
      noticeSent = false;
    else
      try {
        await send(
          id(req),
          order.chatId,
          withAutomaticFooter(
            buildOrderConfirmedMessage(
              settings.orderConfirmedMessage,
              order.orderValueCents || 0,
              order.deliveryFeeCents || 0,
              { deliveryFeeWaived: order.deliveryFeeWaived },
            ),
            settings.automaticReplyFooter,
          ),
        );
      } catch (error) {
        req.log.warn(
          { err: error, orderId: String(order._id) },
          'Order confirmation notice could not be sent',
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
  const order = await Order.findOneAndUpdate(
    { _id: orderId, userId: id(req), status: 'CONFIRMED' },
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
