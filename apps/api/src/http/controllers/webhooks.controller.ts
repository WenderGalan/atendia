import type { FastifyReply, FastifyRequest } from 'fastify';
import { createHmac } from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { config } from '../../config.js';
import { Order, Settings, StandaloneDelivery } from '../../db/models.js';
import { emit, onWahaEvent } from '../../services/engine.js';
import {
  applyUberDeliveryToOrder,
  normalizeUberDeliveryStatus,
} from '../../delivery/uberDirect.js';
import { deliveryNotices } from '../../delivery/statusNotice.js';
import { notifyDeliveryStatus } from '../../delivery/notifyDeliveryStatus.js';
import { safeEqual } from '../../utils/security.js';

export async function uberWebhook(req: FastifyRequest, reply: FastifyReply) {
  const body = req.body as any;
  const externalId = String(body?.data?.id || body?.delivery_id || '').trim();
  if (!externalId) return { ok: true };
  const query = z.object({ u: z.string().optional() }).parse(req.query);
  let settings =
    query.u && mongoose.isValidObjectId(query.u)
      ? await Settings.findOne({ userId: query.u })
      : null;
  if (!settings && body.customer_id)
    settings = await Settings.findOne({ uberCustomerId: String(body.customer_id) });
  if (!settings) {
    reply.code(404);
    return { error: 'Conta da entrega não encontrada' };
  }
  const secret = String(settings.uberWebhookSecret || '');
  if (!secret) {
    reply.code(403);
    return { error: 'Webhook da Uber não configurado' };
  }
  const signature = String(req.headers['x-uber-signature'] || '').toLowerCase();
  const rawBody = (req as any).rawBody || JSON.stringify(body);
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  if (!signature || !safeEqual(signature, expected)) {
    reply.code(401);
    return { error: 'Assinatura inválida' };
  }
  const data = body?.data || {};
  if (!data.status) return { ok: true };
  const status = normalizeUberDeliveryStatus(data.status);
  const courier = data.courier || {};
  const result = {
    externalId,
    status,
    trackingUrl: data.tracking_url || data.trackingUrl || undefined,
    courierName: courier.name || undefined,
    courierPhone: courier.phone_number || courier.phone || undefined,
    courierVehicle:
      [courier.vehicle_make, courier.vehicle_model, courier.vehicle_color]
        .filter(Boolean)
        .join(' ')
        .trim() ||
      courier.vehicle_type ||
      undefined,
    courierPlate:
      courier.vehicle_license_plate || courier.license_plate || courier.plate || undefined,
  };
  const order = await Order.findOne({ 'delivery.externalId': externalId });
  if (order) {
    const before = {
      courierName: order.delivery?.courierName,
      courierVehicle: order.delivery?.courierVehicle,
      courierPlate: order.delivery?.courierPlate,
      trackingUrl: order.delivery?.trackingUrl,
    };
    const change = applyUberDeliveryToOrder(order, result);
    const courierAssigned = !before.courierName && !!result.courierName;
    const noticeStatus = change.status === 'pending' && courierAssigned ? 'pickup' : change.status;
    const detailChanged =
      before.courierName !== result.courierName ||
      before.courierVehicle !== result.courierVehicle ||
      before.courierPlate !== result.courierPlate ||
      before.trackingUrl !== result.trackingUrl;
    if (change.changed || detailChanged) {
      await order.save();
      if (change.changed || courierAssigned)
        await notifyDeliveryStatus(
          String(order.userId),
          deliveryNotices(
            settings,
            noticeStatus,
            {
              externalId: result.externalId,
              customerName: order.contactName,
              courierName: result.courierName,
              courierVehicle: result.courierVehicle,
              courierPlate: result.courierPlate,
              trackingUrl: result.trackingUrl,
            },
            order.chatId,
            `/?chat=${encodeURIComponent(order.chatId)}#inbox`,
          ),
          req.log,
        );
      emit(String(order.userId), 'order.updated', order);
    }
  }
  const delivery = await StandaloneDelivery.findOne({ externalId });
  if (delivery) {
    const previousStatus = delivery.status;
    const courierAssigned = !delivery.courierName && !!result.courierName;
    const noticeStatus = previousStatus === status && courierAssigned ? 'pickup' : status;
    const detailChanged =
      delivery.courierName !== result.courierName ||
      delivery.courierVehicle !== result.courierVehicle ||
      delivery.courierPlate !== result.courierPlate ||
      delivery.trackingUrl !== result.trackingUrl;
    delivery.status = status;
    delivery.trackingUrl = result.trackingUrl;
    delivery.courierName = result.courierName;
    delivery.courierPhone = result.courierPhone;
    delivery.courierVehicle = result.courierVehicle;
    delivery.courierPlate = result.courierPlate;
    delivery.updatedAt = new Date().toISOString();
    if (status === 'delivered') delivery.deliveredAt = new Date().toISOString();
    if (previousStatus !== status || detailChanged) {
      await delivery.save();
      if ((previousStatus !== status || courierAssigned) && delivery.recipientPhone)
        await notifyDeliveryStatus(
          String(delivery.userId),
          deliveryNotices(
            settings,
            noticeStatus,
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
      emit(String(delivery.userId), 'delivery.updated', { _id: delivery._id });
    }
  }
  return { ok: true };
}

export async function wahaWebhook(req: FastifyRequest, reply: FastifyReply) {
  const token = req.headers['x-atendia-webhook-secret'];
  if (typeof token !== 'string' || !safeEqual(token, config.WAHA_WEBHOOK_SECRET)) {
    reply.code(403);
    return { error: 'Forbidden' };
  }
  await onWahaEvent(req.body);
  return { ok: true };
}
