import { config } from '../config.js';
import { Order, Settings } from '../db/models.js';
import { formatDurationMinutes } from '../utils/duration.js';
import {
  createNotification,
  teamNotificationEnabled,
  sendNotificationToUser,
  type PushPayload,
} from './notifications.js';
import { formatScheduledFor } from './orders.js';

export const ORDER_SCHEDULED_NOTIFY_DEFAULT_MINUTES = 60;
const ORDER_SCHEDULED_NOTIFY_INTERVAL_MS = 60_000;
const ACTIVE_ORDER_STATUSES = ['AWAITING_REVIEW', 'CONFIRMED'] as const;

type OrderScheduleAlertEmitter = (userId: string, event: string, data: unknown) => void;
type OrderScheduleAlertErrorReporter = (error: unknown, context: string) => void;

let timer: ReturnType<typeof setInterval> | undefined;

export function normalizeOrderScheduledNotifyMinutes(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 1440
    ? value
    : ORDER_SCHEDULED_NOTIFY_DEFAULT_MINUTES;
}

export function isOrderScheduledAlertDue(
  order: {
    status?: string | null;
    origin?: string | null;
    scheduledFor?: Date | string | null;
    scheduledAlertedFor?: Date | string | null;
  },
  minutes: number,
  now: Date,
) {
  if (!ACTIVE_ORDER_STATUSES.includes(order.status as (typeof ACTIVE_ORDER_STATUSES)[number]))
    return false;
  if (order.origin === 'simulation') return false;
  if (!order.scheduledFor) return false;
  const scheduled = new Date(order.scheduledFor);
  if (Number.isNaN(scheduled.getTime())) return false;
  const remaining = scheduled.getTime() - now.getTime();
  if (remaining <= 0 || remaining > minutes * 60_000) return false;
  if (order.scheduledAlertedFor) {
    const alerted = new Date(order.scheduledAlertedFor);
    if (alerted.getTime() === scheduled.getTime()) return false;
  }
  return true;
}

export function orderScheduledNotification(
  order: {
    _id: unknown;
    chatId: string;
    contactName?: string | null;
    number?: number | null;
    scheduleText?: string | null;
    scheduledFor: Date | string;
  },
  now = new Date(),
): PushPayload {
  const phone = String(order.chatId).split('@')[0];
  const safeName = typeof order.contactName === 'string' ? order.contactName.trim() : '';
  const who = safeName && safeName !== '[object Object]' ? safeName : phone;
  const scheduled = new Date(order.scheduledFor);
  const minutes = Math.max(1, Math.ceil((scheduled.getTime() - now.getTime()) / 60_000));
  const label =
    formatScheduledFor(scheduled, config.BUSINESS_TIME_ZONE) ||
    String(order.scheduleText || '').trim();
  const subject = order.number ? `Pedido #${order.number} de ${who}` : `Pedido de ${who}`;
  const link = '/#orders';
  return {
    title: 'Pedido programado se aproximando',
    body: `${subject} está programado${label ? ` para ${label}` : ''} (em ${formatDurationMinutes(minutes)}).`,
    chatId: order.chatId,
    tag: `order-scheduled-${String(order._id)}-${scheduled.getTime()}`,
    url: link,
    link,
  };
}

export async function scanOrderScheduledAlerts({
  emit,
  now = new Date(),
  reportError,
}: {
  emit: OrderScheduleAlertEmitter;
  now?: Date;
  reportError?: OrderScheduleAlertErrorReporter;
}) {
  const accounts = await Settings.find()
    .select('userId orderScheduledNotifyEnabled orderScheduledNotifyMinutes')
    .lean();
  let created = 0;

  for (const account of accounts) {
    if (!teamNotificationEnabled(account, 'order-scheduled')) continue;
    const userId = String(account.userId);
    const minutes = normalizeOrderScheduledNotifyMinutes(account.orderScheduledNotifyMinutes);
    const deadline = new Date(now.getTime() + minutes * 60_000);
    const candidates = await Order.find({
      userId,
      status: { $in: ACTIVE_ORDER_STATUSES },
      origin: { $ne: 'simulation' },
      scheduledFor: { $gt: now, $lte: deadline },
    })
      .select('chatId contactName number scheduleText scheduledFor scheduledAlertedFor')
      .lean();

    for (const candidate of candidates) {
      if (!isOrderScheduledAlertDue(candidate, minutes, now)) continue;
      const scheduledFor = candidate.scheduledFor;
      if (!scheduledFor) continue;
      const claimed = await Order.findOneAndUpdate(
        {
          _id: candidate._id,
          userId,
          status: { $in: ACTIVE_ORDER_STATUSES },
          scheduledFor,
          scheduledAlertedFor: { $ne: scheduledFor },
        },
        { $set: { scheduledAlertedFor: scheduledFor } },
        { new: true },
      ).lean();
      if (!claimed) continue;

      let notification;
      let payload: PushPayload;
      try {
        payload = orderScheduledNotification({ ...claimed, scheduledFor }, now);
        notification = await createNotification(userId, payload, 'order-scheduled');
        created++;
      } catch (error) {
        await Order.updateOne(
          { _id: candidate._id, userId, scheduledFor, scheduledAlertedFor: scheduledFor },
          { $unset: { scheduledAlertedFor: 1 } },
        );
        reportError?.(error, 'Order schedule alert notification could not be created');
        continue;
      }

      try {
        emit(userId, 'notification.created', notification);
      } catch (error) {
        reportError?.(error, 'Order schedule alert event could not be emitted');
      }
      void sendNotificationToUser(userId, payload, (error) =>
        reportError?.(error, 'Order schedule alert push delivery failed'),
      ).catch((error) => reportError?.(error, 'Order schedule alert push could not be sent'));
    }
  }
  return created;
}

export function startOrderScheduledAlerts(
  emit: OrderScheduleAlertEmitter,
  reportError?: OrderScheduleAlertErrorReporter,
) {
  if (timer) return;
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await scanOrderScheduledAlerts({ emit, reportError });
    } catch (error) {
      reportError?.(error, 'Order schedule alert scan failed');
    } finally {
      running = false;
    }
  };
  void run();
  timer = setInterval(() => void run(), ORDER_SCHEDULED_NOTIFY_INTERVAL_MS);
  timer.unref();
}

export function stopOrderScheduledAlerts() {
  if (timer) clearInterval(timer);
  timer = undefined;
}
