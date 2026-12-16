import { sendNotification, setVapidDetails } from 'web-push';
import { config } from '../config.js';
import { PushSubscription, UserNotification } from '../db/models.js';

export type PushPayload = {
  title: string;
  body: string;
  url?: string;
  chatId?: string;
  tag?: string;
  link?: string;
};

export type PushErrorReporter = (error: unknown, status: number) => void;

const enabled = Boolean(config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY);

if (enabled)
  setVapidDetails(config.VAPID_SUBJECT, config.VAPID_PUBLIC_KEY, config.VAPID_PRIVATE_KEY);

export const pushConfigured = () => enabled;

export const pushPublicKey = () => (enabled ? config.VAPID_PUBLIC_KEY : '');

export async function createNotification(userId: string, payload: PushPayload, kind = 'handoff') {
  return UserNotification.create({
    userId,
    kind,
    title: payload.title,
    body: payload.body,
    chatId: payload.chatId || '',
    link: payload.link || '',
  });
}

export async function createNotificationOnce(
  userId: string,
  payload: PushPayload,
  kind: string,
  dedupeKey: string,
) {
  try {
    const existing = await UserNotification.findOne({ userId, dedupeKey }).lean();
    if (existing) return null;
    return await UserNotification.create({
      userId,
      kind,
      title: payload.title,
      body: payload.body,
      chatId: payload.chatId || '',
      link: payload.link || '',
      dedupeKey,
    });
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) return null;
    throw error;
  }
}

export async function sendNotificationToUser(
  userId: string,
  payload: PushPayload,
  reportError?: PushErrorReporter,
) {
  if (!enabled)
    return { sent: 0, failed: 0, removed: 0, total: 0, skipped: true, errors: [] as number[] };
  const subscriptions = await PushSubscription.find({ userId }).lean();
  let sent = 0,
    failed = 0,
    removed = 0;
  const errors: number[] = [];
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
        const status = Number((error as { statusCode?: number }).statusCode) || 0;
        reportError?.(error, status);
        if ([401, 403, 404, 410].includes(status)) {
          await PushSubscription.deleteOne({ _id: subscription._id });
          removed++;
        } else {
          failed++;
          if (status) errors.push(status);
        }
      }
    }),
  );
  return { sent, failed, removed, total: subscriptions.length, skipped: false, errors };
}

export function handoffNotification(
  chatId: string,
  reason?: string | null,
  contactName?: string | null,
): PushPayload {
  const number = String(chatId).split('@')[0];
  const name = typeof contactName === 'string' ? contactName.trim() : '';
  const who = name && name !== '[object Object]' ? name : number;
  return {
    title: 'Atendimento solicitado',
    body: reason
      ? `Cliente ${who} aguarda atendimento: ${reason}`
      : `Cliente ${who} aguarda atendimento no WhatsApp.`,
    chatId,
    tag: `handoff-${chatId}`,
    url: `/?chat=${encodeURIComponent(chatId)}#inbox`,
  };
}

export type TeamNotificationKind =
  'handoff' | 'order' | 'order-scheduled' | 'knowledge-completed' | 'knowledge-failed' | 'payment';

export type TeamNotificationSettings = {
  handoffNotifyEnabled?: boolean | null;
  orderNotifyEnabled?: boolean | null;
  orderScheduledNotifyEnabled?: boolean | null;
  knowledgeCompletedNotifyEnabled?: boolean | null;
  knowledgeFailedNotifyEnabled?: boolean | null;
  paymentNotifyEnabled?: boolean | null;
};

export function notificationEnabled(value: unknown) {
  return value !== false;
}

export function teamNotificationEnabled(
  settings: TeamNotificationSettings | null | undefined,
  kind: TeamNotificationKind,
) {
  if (kind === 'handoff') return notificationEnabled(settings?.handoffNotifyEnabled);
  if (kind === 'order') return notificationEnabled(settings?.orderNotifyEnabled);
  if (kind === 'order-scheduled') return notificationEnabled(settings?.orderScheduledNotifyEnabled);
  if (kind === 'knowledge-completed')
    return notificationEnabled(settings?.knowledgeCompletedNotifyEnabled);
  if (kind === 'payment') return notificationEnabled(settings?.paymentNotifyEnabled);
  return notificationEnabled(settings?.knowledgeFailedNotifyEnabled);
}

export type KnowledgeAnalysisNotification = {
  runId: string;
  periodLabel: string;
  analyzedChats: number;
  suggestions: number;
  partial?: boolean;
  truncated?: boolean;
};

export function knowledgeSuggestionsNotification({
  runId,
  periodLabel,
  analyzedChats,
  suggestions,
  partial = false,
  truncated = false,
}: KnowledgeAnalysisNotification): PushPayload {
  const link = `/?knowledge=${encodeURIComponent(runId)}#knowledge`;
  const chats = `${analyzedChats} ${analyzedChats === 1 ? 'conversa' : 'conversas'}`;
  const found = `${suggestions} ${suggestions === 1 ? 'tópico' : 'tópicos'}`;
  const warning = partial
    ? ' A análise foi parcial; você pode tentar um período maior.'
    : truncated
      ? ' Analisamos as conversas mais recentes do período.'
      : '';
  return {
    title: suggestions ? 'Sugestões de tópicos prontas' : 'Análise das conversas concluída',
    body: suggestions
      ? `Analisamos ${chats} no período de ${periodLabel} e encontramos ${found} para revisar.${warning}`
      : `Nenhum tópico com resposta clara foi encontrado no período de ${periodLabel}.${warning}`,
    link,
    url: link,
    tag: `knowledge-${runId}`,
  };
}

export function knowledgeAnalysisFailedNotification(
  runId: string,
  reason = 'A análise não terminou.',
): PushPayload {
  const link = `/?knowledge=${encodeURIComponent(runId)}#knowledge`;
  return {
    title: 'Não foi possível analisar as conversas',
    body: `${reason} Abra o Conhecimento para tentar novamente.`,
    link,
    url: link,
    tag: `knowledge-${runId}`,
  };
}
