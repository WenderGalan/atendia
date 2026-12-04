import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { PushSubscription, UserNotification } from '../../db/models.js';
import { emit } from '../../services/engine.js';
import {
  createNotification,
  pushConfigured,
  pushPublicKey,
  sendNotificationToUser,
} from '../../services/notifications.js';
import { id } from '../context.js';

export async function listNotifications(req: FastifyRequest) {
  const userId = id(req);
  const [subscriptions, items, unreadCount] = await Promise.all([
    PushSubscription.countDocuments({ userId }),
    UserNotification.find({ userId })
      .select('kind title body chatId link readAt createdAt')
      .sort({ createdAt: -1 })
      .limit(30)
      .lean(),
    UserNotification.countDocuments({ userId, readAt: null }),
  ]);
  return {
    enabled: pushConfigured(),
    publicKey: pushPublicKey(),
    subscriptions,
    unreadCount,
    items: items.map((item: any) => ({
      id: String(item._id),
      kind: item.kind,
      title: item.title,
      body: item.body,
      chatId: item.chatId,
      link: item.link || '',
      readAt: item.readAt,
      createdAt: item.createdAt,
    })),
  };
}

export async function readAllNotifications(req: FastifyRequest) {
  await UserNotification.updateMany(
    { userId: id(req), readAt: null },
    { $set: { readAt: new Date() } },
  );
  return { ok: true };
}

export async function readNotification(req: FastifyRequest) {
  const notificationId = z.object({ id: z.string().min(1) }).parse(req.params).id;
  await UserNotification.updateOne(
    { _id: notificationId, userId: id(req) },
    { $set: { readAt: new Date() } },
  );
  return { ok: true };
}

export async function clearNotifications(req: FastifyRequest) {
  await UserNotification.deleteMany({ userId: id(req) });
  return { ok: true };
}

export async function subscribeNotifications(req: FastifyRequest) {
  const { endpoint, expirationTime, keys } = z
    .object({
      endpoint: z.string().url(),
      expirationTime: z.number().nullable().optional(),
      keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
    })
    .parse(req.body);
  await PushSubscription.updateOne(
    { userId: id(req), endpoint },
    { $set: { expirationTime: expirationTime ?? null, keys } },
    { upsert: true },
  );
  return { ok: true };
}

export async function unsubscribeNotifications(req: FastifyRequest) {
  const { endpoint } = z.object({ endpoint: z.string().min(1) }).parse(req.body);
  await PushSubscription.deleteMany({ userId: id(req), endpoint });
  return { ok: true };
}

export async function testNotification(req: FastifyRequest) {
  const payload = {
    title: 'Teste AtendIA',
    body: 'As notificações push estão funcionando neste dispositivo.',
    url: '/#inbox',
    tag: 'atendia-test',
  };
  const notification = await createNotification(id(req), payload, 'test');
  emit(id(req), 'notification.created', notification);
  return sendNotificationToUser(id(req), payload, (error, status) =>
    req.log.warn({ err: error, status, userId: id(req) }, 'Push notification delivery failed'),
  );
}
