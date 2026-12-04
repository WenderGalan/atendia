import { emit, send } from '../services/engine.js';
import { createNotification, sendNotificationToUser } from '../services/notifications.js';
import { deliveryNotices } from './statusNotice.js';

export async function notifyDeliveryStatus(
  userId: string,
  notices: ReturnType<typeof deliveryNotices>,
  log?: { warn: (obj: unknown, message: string) => void },
) {
  if (!notices) return;
  if (notices.customerMessage)
    await send(userId, notices.chatId, notices.customerMessage).catch((error) =>
      log?.warn({ err: error }, 'Delivery WhatsApp notice failed'),
    );
  if (!notices.team) return;
  const notification = await createNotification(userId, notices.team, 'delivery');
  emit(userId, 'notification.created', notification);
  void sendNotificationToUser(userId, notices.team, (error, status) =>
    log?.warn({ err: error, status }, 'Delivery push notification failed'),
  ).catch((error) => log?.warn({ err: error }, 'Delivery push notification failed'));
}
