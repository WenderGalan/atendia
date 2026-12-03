import { sendNotification, setVapidDetails } from 'web-push';
import { config } from './config.js';
import { PushSubscription } from './models.js';

export type PushPayload = {
  title: string;
  body: string;
  url?: string;
  chatId?: string;
  tag?: string;
};

const enabled = Boolean(config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY);

if (enabled)
  setVapidDetails(config.VAPID_SUBJECT, config.VAPID_PUBLIC_KEY, config.VAPID_PRIVATE_KEY);

export const pushConfigured = () => enabled;

export const pushPublicKey = () => (enabled ? config.VAPID_PUBLIC_KEY : '');

export async function sendNotificationToUser(userId: string, payload: PushPayload) {
  if (!enabled) return { sent: 0, failed: 0, skipped: true };
  const subscriptions = await PushSubscription.find({ userId }).lean();
  let sent = 0,
    failed = 0;
  await Promise.all(
    subscriptions.map(async (subscription) => {
      const keys = subscription.keys;
      if (!keys?.p256dh || !keys.auth) {
        failed++;
        return;
      }
      try {
        await sendNotification(
          {
            endpoint: subscription.endpoint,
            expirationTime: subscription.expirationTime ?? undefined,
            keys: {
              p256dh: keys.p256dh,
              auth: keys.auth,
            },
          },
          JSON.stringify(payload),
          { TTL: 300 },
        );
        sent++;
      } catch (error) {
        const status = Number((error as { statusCode?: number }).statusCode);
        if (status === 404 || status === 410)
          await PushSubscription.deleteOne({ _id: subscription._id });
        else failed++;
      }
    }),
  );
  return { sent, failed, skipped: false };
}

export function handoffNotification(chatId: string, reason?: string | null): PushPayload {
  const number = String(chatId).split('@')[0];
  return {
    title: 'Atendimento solicitado',
    body: reason
      ? `Cliente ${number} aguarda atendimento: ${reason}`
      : `Cliente ${number} aguarda atendimento no WhatsApp.`,
    chatId,
    tag: `handoff-${chatId}`,
    url: `/?chat=${encodeURIComponent(chatId)}#inbox`,
  };
}
