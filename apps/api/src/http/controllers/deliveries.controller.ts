import type { FastifyReply, FastifyRequest } from 'fastify';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Order, StandaloneDelivery, WhatsappSession, userSettings } from '../../db/models.js';
import { emit } from '../../services/engine.js';
import { orderAddressInput, orderDeliveryFeeCents } from '../../services/orders.js';
import {
  applyUberDeliveryToOrder,
  cancelUberDelivery,
  createUberDelivery,
  DeliveryProviderError,
  getUberDelivery,
  isUberAddressComplete,
  isUberConfigured,
  quoteUberDelivery,
} from '../../delivery/uberDirect.js';
import { deliveryNotices } from '../../delivery/statusNotice.js';
import { notifyDeliveryStatus } from '../../delivery/notifyDeliveryStatus.js';
import { searchAddress } from '../../integrations/geocode.js';
import { paymentIsEligibleForFulfillment } from '../../services/paymentSync.js';
import { id, params } from '../context.js';

export async function quoteDelivery(req: FastifyRequest, reply: FastifyReply) {
  const { address } = z.object({ address: orderAddressInput }).parse(req.body ?? {});
  const settings = await userSettings(id(req));
  if (!settings.deliveryQuoteEnabled) {
    reply.code(409);
    return { error: 'Cotação de entrega desabilitada' };
  }
  if (!isUberConfigured(settings)) {
    reply.code(409);
    return { error: 'Configure as credenciais da Uber em Configurações → Entrega' };
  }
  try {
    const quote = await quoteUberDelivery(settings, settings.storeAddress, address);
    return { quote };
  } catch (error) {
    if (error instanceof DeliveryProviderError) {
      reply.code(error.status);
      return { error: error.message };
    }
    req.log.warn({ err: error, status: (error as any)?.status }, 'Delivery quote failed');
    reply.code(502);
    return { error: 'Não foi possível calcular a entrega agora.' };
  }
}

export async function quoteOrderDelivery(req: FastifyRequest, reply: FastifyReply) {
  const orderId = params(req);
  if (!mongoose.isValidObjectId(orderId)) {
    reply.code(404);
    return { error: 'Pedido não encontrado' };
  }
  const order = await Order.findOne({
    _id: orderId,
    userId: id(req),
    status: { $in: ['AWAITING_REVIEW', 'CONFIRMED'] },
  });
  if (!order) {
    reply.code(409);
    return { error: 'Pedido não encontrado ou já finalizado' };
  }
  if (order.fulfillment !== 'DELIVERY') {
    reply.code(409);
    return { error: 'O pedido não é de entrega' };
  }
  const settings = await userSettings(id(req));
  if (!settings.deliveryQuoteEnabled) {
    reply.code(409);
    return { error: 'Cotação de entrega desabilitada' };
  }
  if (!isUberConfigured(settings)) {
    reply.code(409);
    return { error: 'Configure as credenciais da Uber em Configurações → Entrega' };
  }
  try {
    const quote = await quoteUberDelivery(settings, settings.storeAddress, order.address);
    order.quote = quote as any;
    await order.save();
    emit(id(req), 'order.updated', order);
    return { order, quote };
  } catch (error) {
    if (error instanceof DeliveryProviderError) {
      reply.code(error.status);
      return { error: error.message };
    }
    req.log.warn(
      { err: error, orderId, status: (error as any)?.status },
      'Order delivery quote failed',
    );
    reply.code(502);
    return { error: 'Não foi possível calcular a entrega agora.' };
  }
}

export async function requestOrderDelivery(req: FastifyRequest, reply: FastifyReply) {
  const orderId = params(req);
  if (!mongoose.isValidObjectId(orderId)) {
    reply.code(404);
    return { error: 'Pedido não encontrado' };
  }
  const { weightKg } = z.object({ weightKg: z.number().min(0.1).max(20) }).parse(req.body ?? {});
  const order = await Order.findOne({
    _id: orderId,
    userId: id(req),
    status: 'CONFIRMED',
    fulfillment: 'DELIVERY',
  });
  if (!order) {
    reply.code(409);
    return { error: 'Pedido não encontrado ou ainda não confirmado' };
  }
  if (!(await paymentIsEligibleForFulfillment(id(req), order))) {
    reply.code(409);
    return { error: 'Confirme o pagamento antes de solicitar a entrega.' };
  }
  if (!order.quote?.externalId) {
    reply.code(409);
    return { error: 'Calcule a entrega antes de solicitar' };
  }
  if (order.quote.expiresAt && new Date(order.quote.expiresAt).getTime() < Date.now()) {
    reply.code(409);
    return { error: 'Cotação expirada; recalcule a entrega' };
  }
  if (order.delivery && !['canceled', 'delivered'].includes(order.delivery.status)) {
    reply.code(409);
    return { error: 'A entrega já foi solicitada' };
  }
  const settings = await userSettings(id(req));
  if (!settings.deliveryQuoteEnabled) {
    reply.code(409);
    return { error: 'Cotação de entrega desabilitada' };
  }
  const session = await WhatsappSession.findOne({ userId: id(req) });
  const storePhone = String(session?.connectedNumber || '').trim();
  if (!storePhone) {
    reply.code(409);
    return { error: 'Conecte o WhatsApp da loja para informar o telefone de retirada à Uber.' };
  }
  if (!order.chatId || order.chatId.startsWith('__')) {
    reply.code(409);
    return { error: 'Telefone do cliente não disponível para a entrega.' };
  }
  try {
    const result = await createUberDelivery(
      settings,
      order.quote.externalId,
      { name: 'Loja', phone: storePhone, address: settings.storeAddress },
      {
        name: order.contactName?.trim() || 'Cliente',
        phone: order.chatId,
        address: order.address,
      },
      order.items.map((item, index) => ({
        description: item.description,
        quantity: item.quantity,
        weightKg: index === 0 ? weightKg : undefined,
      })),
    );
    order.packageWeightKg = weightKg;
    order.deliveryFeeCents = order.deliveryFeeWaived ? 0 : order.quote.feeCents;
    order.totalCents = (order.orderValueCents || 0) + orderDeliveryFeeCents(order);
    const now = new Date().toISOString();
    order.delivery = {
      provider: 'uber',
      externalId: result.externalId,
      status: result.status,
      trackingUrl: result.trackingUrl,
      courierName: result.courierName,
      courierPhone: result.courierPhone,
      courierVehicle: result.courierVehicle,
      courierPlate: result.courierPlate,
      requestedAt: now,
      updatedAt: now,
    } as any;
    await order.save();
    await notifyDeliveryStatus(
      id(req),
      deliveryNotices(
        settings,
        'requested',
        {
          externalId: result.externalId,
          customerName: order.contactName,
          trackingUrl: result.trackingUrl,
        },
        order.chatId,
        '/#deliveries',
      ),
      req.log,
    );
    emit(id(req), 'order.updated', order);
    return { order };
  } catch (error) {
    if (error instanceof DeliveryProviderError) {
      reply.code(error.status);
      return { error: error.message };
    }
    req.log.warn({ status: (error as any)?.status }, 'Delivery request failed');
    reply.code(502);
    return { error: 'Não foi possível solicitar a entrega agora.' };
  }
}

export async function cancelOrderDelivery(req: FastifyRequest, reply: FastifyReply) {
  const orderId = params(req);
  if (!mongoose.isValidObjectId(orderId)) {
    reply.code(404);
    return { error: 'Pedido não encontrado' };
  }
  const order = await Order.findOne({
    _id: orderId,
    userId: id(req),
    status: 'CONFIRMED',
    'delivery.externalId': { $exists: true },
  });
  if (
    !order?.delivery ||
    !['requested', 'pending', 'pickup', 'in_transit'].includes(order.delivery.status)
  ) {
    reply.code(409);
    return { error: 'Não há entrega ativa para cancelar' };
  }
  const settings = await userSettings(id(req));
  try {
    const result = await cancelUberDelivery(settings, order.delivery.externalId);
    order.delivery = {
      ...(order.delivery as any),
      status: 'canceled',
      trackingUrl: result.trackingUrl,
      courierName: result.courierName,
      courierPhone: result.courierPhone,
      courierVehicle: result.courierVehicle,
      courierPlate: result.courierPlate,
      updatedAt: new Date().toISOString(),
    };
    await order.save();
    await notifyDeliveryStatus(
      id(req),
      deliveryNotices(
        settings,
        'canceled',
        {
          externalId: order.delivery?.externalId,
          customerName: order.contactName,
          courierName: order.delivery?.courierName ?? undefined,
          courierVehicle: order.delivery?.courierVehicle ?? undefined,
          courierPlate: order.delivery?.courierPlate ?? undefined,
          trackingUrl: order.delivery?.trackingUrl ?? undefined,
        },
        order.chatId,
        '/#deliveries',
      ),
      req.log,
    );
    emit(id(req), 'order.updated', order);
    return { order };
  } catch (error) {
    if (error instanceof DeliveryProviderError) {
      reply.code(error.status);
      return { error: error.message };
    }
    req.log.warn({ status: (error as any)?.status }, 'Order delivery cancel failed');
    reply.code(502);
    return { error: 'Não foi possível cancelar a entrega agora.' };
  }
}

export async function refreshOrderDelivery(req: FastifyRequest, reply: FastifyReply) {
  const orderId = params(req);
  if (!mongoose.isValidObjectId(orderId)) {
    reply.code(404);
    return { error: 'Pedido não encontrado' };
  }
  const order = await Order.findOne({
    _id: orderId,
    userId: id(req),
    'delivery.externalId': { $exists: true },
  });
  if (!order?.delivery?.externalId) {
    reply.code(409);
    return { error: 'Entrega não encontrada' };
  }
  const settings = await userSettings(id(req));
  try {
    const result = await getUberDelivery(settings, order.delivery.externalId);
    const change = applyUberDeliveryToOrder(order, result);
    await order.save();
    if (change.changed) {
      await notifyDeliveryStatus(
        id(req),
        deliveryNotices(
          settings,
          change.status,
          {
            externalId: order.delivery?.externalId,
            customerName: order.contactName,
            courierName: order.delivery?.courierName ?? undefined,
            courierVehicle: order.delivery?.courierVehicle ?? undefined,
            courierPlate: order.delivery?.courierPlate ?? undefined,
            trackingUrl: order.delivery?.trackingUrl ?? undefined,
          },
          order.chatId,
          '/#deliveries',
        ),
        req.log,
      );
      emit(id(req), 'order.updated', order);
    }
    return { order };
  } catch (error) {
    if (error instanceof DeliveryProviderError) {
      reply.code(error.status);
      return { error: error.message };
    }
    req.log.warn({ status: (error as any)?.status }, 'Delivery refresh failed');
    reply.code(502);
    return { error: 'Não foi possível atualizar a entrega agora.' };
  }
}

export async function createDelivery(req: FastifyRequest, reply: FastifyReply) {
  const data = z
    .object({
      address: orderAddressInput,
      recipientName: z.string().trim().min(1).max(120),
      recipientPhone: z.string().trim().max(30).default(''),
      packageDescription: z.string().trim().min(1).max(200),
      packageQuantity: z.number().int().min(1).max(20).default(1),
      weightKg: z.number().min(0.1),
      dimensions: z.string().trim().max(80).default(''),
      paymentConfirmed: z.literal(true),
    })
    .parse(req.body ?? {});
  const settings = await userSettings(id(req));
  if (!settings.deliveryQuoteEnabled) {
    reply.code(409);
    return { error: 'Cotação de entrega desabilitada' };
  }
  if (!settings.deliveryQuoteEnabled || !isUberConfigured(settings)) {
    reply.code(409);
    return { error: 'Configure as credenciais da Uber em Configurações → Entrega' };
  }
  if (data.weightKg > 20) {
    reply.code(400);
    return {
      error:
        'A Uber Direct aceita até 20 kg por volume. Para itens maiores, use outro veículo/provedor.',
    };
  }
  let phone = data.recipientPhone.replace(/\D/g, '');
  if (phone.length === 10 || phone.length === 11) phone = `55${phone}`;
  if (!phone || phone.length < 12 || phone.length > 15) {
    reply.code(400);
    return { error: 'Informe um WhatsApp válido do destinatário para a Uber.' };
  }
  const session = await WhatsappSession.findOne({ userId: id(req) });
  const storePhone = String(session?.connectedNumber || '').trim();
  if (!storePhone) {
    reply.code(409);
    return { error: 'Conecte o WhatsApp da loja para informar o telefone de retirada à Uber.' };
  }
  try {
    const quote = await quoteUberDelivery(settings, settings.storeAddress, data.address);
    const result = await createUberDelivery(
      settings,
      quote.externalId,
      { name: 'Loja', phone: storePhone, address: settings.storeAddress },
      {
        name: data.recipientName.trim() || 'Destinatário',
        phone: data.recipientPhone,
        address: data.address,
      },
      [
        {
          description: data.packageDescription,
          quantity: String(data.packageQuantity),
          weightKg: data.weightKg,
        },
      ],
    );
    const now = new Date().toISOString();
    const delivery = await StandaloneDelivery.create({
      userId: id(req),
      provider: 'uber',
      externalId: result.externalId,
      status: result.status,
      trackingUrl: result.trackingUrl,
      courierName: result.courierName,
      courierPhone: result.courierPhone,
      courierVehicle: result.courierVehicle,
      courierPlate: result.courierPlate,
      quote,
      pickupAddress: settings.storeAddress,
      dropoffAddress: data.address,
      recipientName: data.recipientName,
      recipientPhone: phone,
      packageDescription: data.packageDescription,
      packageQuantity: data.packageQuantity,
      weightKg: data.weightKg,
      dimensions: data.dimensions,
      paymentConfirmedAt: new Date(),
      requestedAt: now,
      updatedAt: now,
    });
    if (phone) {
      await notifyDeliveryStatus(
        id(req),
        deliveryNotices(
          settings,
          'requested',
          {
            externalId: result.externalId,
            customerName: data.recipientName,
            trackingUrl: result.trackingUrl,
          },
          `${phone}@c.us`,
          '/#deliveries',
        ),
        req.log,
      );
    }
    return { delivery, quote };
  } catch (error) {
    if (error instanceof DeliveryProviderError) {
      reply.code(error.status);
      return { error: error.message };
    }
    req.log.warn({ status: (error as any)?.status }, 'Standalone delivery request failed');
    reply.code(502);
    return { error: 'Não foi possível solicitar a entrega agora.' };
  }
}

export async function searchGeocode(req: FastifyRequest, reply: FastifyReply) {
  const { q } = z.object({ q: z.string().trim().min(3).max(160) }).parse(req.query);
  try {
    return { items: await searchAddress(q) };
  } catch {
    reply.code(502);
    return { error: 'Não foi possível buscar endereços agora.' };
  }
}

export async function cancelDelivery(req: FastifyRequest, reply: FastifyReply) {
  const deliveryId = params(req);
  if (!mongoose.isValidObjectId(deliveryId)) {
    reply.code(404);
    return { error: 'Entrega não encontrada' };
  }
  const delivery = await StandaloneDelivery.findOne({ _id: deliveryId, userId: id(req) });
  if (!delivery) {
    reply.code(404);
    return { error: 'Entrega não encontrada' };
  }
  if (!['requested', 'pending', 'pickup', 'in_transit'].includes(delivery.status)) {
    reply.code(409);
    return { error: 'Não há entrega ativa para cancelar' };
  }
  const settings = await userSettings(id(req));
  try {
    const result = await cancelUberDelivery(settings, delivery.externalId);
    delivery.status = 'canceled';
    delivery.trackingUrl = result.trackingUrl;
    delivery.courierName = result.courierName;
    delivery.courierPhone = result.courierPhone;
    delivery.courierVehicle = result.courierVehicle;
    delivery.courierPlate = result.courierPlate;
    delivery.updatedAt = new Date().toISOString();
    await delivery.save();
    if (delivery.recipientPhone)
      await notifyDeliveryStatus(
        id(req),
        deliveryNotices(
          settings,
          'canceled',
          {
            externalId: delivery.externalId,
            customerName: delivery.recipientName,
            courierName: delivery.courierName,
            courierVehicle: delivery.courierVehicle,
            courierPlate: delivery.courierPlate,
            trackingUrl: delivery.trackingUrl,
          },
          `${delivery.recipientPhone}@c.us`,
          '/#deliveries',
        ),
        req.log,
      );
    emit(id(req), 'delivery.updated', { _id: delivery._id });
    return { delivery };
  } catch (error) {
    if (error instanceof DeliveryProviderError) {
      reply.code(error.status);
      return { error: error.message };
    }
    req.log.warn({ status: (error as any)?.status }, 'Standalone delivery cancel failed');
    reply.code(502);
    return { error: 'Não foi possível cancelar a entrega agora.' };
  }
}

export async function deleteDelivery(req: FastifyRequest, reply: FastifyReply) {
  const deliveryId = params(req);
  if (!mongoose.isValidObjectId(deliveryId)) {
    reply.code(404);
    return { error: 'Entrega não encontrada' };
  }
  const delivery = await StandaloneDelivery.findOne({ _id: deliveryId, userId: id(req) });
  if (!delivery) {
    reply.code(404);
    return { error: 'Entrega não encontrada' };
  }
  if (!['delivered', 'canceled'].includes(delivery.status)) {
    reply.code(409);
    return { error: 'Cancele a entrega antes de excluir o histórico' };
  }
  await delivery.deleteOne();
  emit(id(req), 'delivery.updated', { _id: delivery._id, deleted: true });
  return { ok: true };
}

export async function refreshDelivery(req: FastifyRequest, reply: FastifyReply) {
  const deliveryId = params(req);
  if (!mongoose.isValidObjectId(deliveryId)) {
    reply.code(404);
    return { error: 'Entrega não encontrada' };
  }
  const delivery = await StandaloneDelivery.findOne({ _id: deliveryId, userId: id(req) });
  if (!delivery) {
    reply.code(404);
    return { error: 'Entrega não encontrada' };
  }
  const settings = await userSettings(id(req));
  try {
    const result = await getUberDelivery(settings, delivery.externalId);
    const previous = delivery.status;
    delivery.status = result.status;
    delivery.trackingUrl = result.trackingUrl;
    delivery.courierName = result.courierName;
    delivery.courierPhone = result.courierPhone;
    delivery.courierVehicle = result.courierVehicle;
    delivery.courierPlate = result.courierPlate;
    delivery.updatedAt = new Date().toISOString();
    if (result.status === 'delivered') delivery.deliveredAt = new Date().toISOString();
    await delivery.save();
    if (previous !== result.status) {
      if (delivery.recipientPhone)
        await notifyDeliveryStatus(
          id(req),
          deliveryNotices(
            settings,
            result.status,
            {
              externalId: delivery.externalId,
              customerName: delivery.recipientName,
              courierName: result.courierName,
              courierVehicle: result.courierVehicle,
              courierPlate: result.courierPlate,
              trackingUrl: result.trackingUrl,
            },
            `${delivery.recipientPhone}@c.us`,
            '/#deliveries',
          ),
          req.log,
        );
      emit(id(req), 'delivery.updated', { _id: delivery._id });
    }
    return { delivery };
  } catch (error) {
    if (error instanceof DeliveryProviderError) {
      reply.code(error.status);
      return { error: error.message };
    }
    req.log.warn({ status: (error as any)?.status }, 'Standalone delivery refresh failed');
    reply.code(502);
    return { error: 'Não foi possível atualizar a entrega agora.' };
  }
}

export async function listDeliveries(req: FastifyRequest) {
  const settings = await userSettings(id(req));
  const items = await Order.find({
    userId: id(req),
    fulfillment: 'DELIVERY',
    status: { $in: ['AWAITING_REVIEW', 'CONFIRMED', 'COMPLETED'] },
  })
    .sort({ createdAt: -1 })
    .limit(50)
    .select(
      'number chatId contactName status summary items address fulfillment quote delivery orderValueCents deliveryFeeCents totalCents packageWeightKg paymentConfirmedAt cancelReason createdAt',
    )
    .lean();
  const standalone = await StandaloneDelivery.find({ userId: id(req) })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  return {
    items,
    standalone,
    providers: {
      uber: {
        enabled: !!settings.deliveryQuoteEnabled,
        configured: isUberConfigured(settings) && isUberAddressComplete(settings.storeAddress),
      },
      ninetyNine: { enabled: false, comingSoon: true },
    },
  };
}
