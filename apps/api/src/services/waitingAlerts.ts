import { Conversation, Settings } from '../db/models.js';
import { formatDurationMinutes } from '../utils/duration.js';
import { createNotification, sendNotificationToUser, type PushPayload } from './notifications.js';

export const WAITING_ALERT_DEFAULT_MINUTES = 15;
const WAITING_ALERT_INTERVAL_MS = 60_000;
const WAITING_STATES = ['WAITING_HUMAN', 'HUMAN'] as const;

type WaitingAlertEmitter = (userId: string, event: string, data: unknown) => void;
type WaitingAlertErrorReporter = (error: unknown, context: string) => void;

let timer: ReturnType<typeof setInterval> | undefined;

export function normalizeWaitingAlertMinutes(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 1440
    ? value
    : WAITING_ALERT_DEFAULT_MINUTES;
}

export function waitingAlertEnabled(value: unknown) {
  return value !== false;
}

export function isWaitingAlertDue({
  state,
  waitingSince,
  alertedAt,
  minutes,
  now,
}: {
  state: unknown;
  waitingSince: Date | string | null | undefined;
  alertedAt: Date | string | null | undefined;
  minutes: number;
  now: Date;
}) {
  if (state !== 'WAITING_HUMAN' && state !== 'HUMAN') return false;
  if (alertedAt) return false;
  const since = waitingSince instanceof Date ? waitingSince : new Date(waitingSince || '');
  if (Number.isNaN(since.getTime())) return false;
  return now.getTime() - since.getTime() >= minutes * 60_000;
}

export function waitingAlertNotification(
  conversation: {
    chatId: string;
    state?: string | null;
    contactName?: string | null;
    attendantWaitingSince?: Date | string | null;
  },
  now = new Date(),
): PushPayload {
  const number = String(conversation.chatId).split('@')[0];
  const name = typeof conversation.contactName === 'string' ? conversation.contactName.trim() : '';
  const who = name && name !== '[object Object]' ? name : number;
  const since = conversation.attendantWaitingSince
    ? new Date(conversation.attendantWaitingSince)
    : now;
  const minutes = Math.max(1, Math.floor((now.getTime() - since.getTime()) / 60_000));
  const waiting =
    conversation.state === 'HUMAN' ? 'aguarda resposta da equipe' : 'aguarda um atendente';
  return {
    title: 'Cliente aguardando atendimento',
    body: `Cliente ${who} ${waiting} há ${formatDurationMinutes(minutes)}.`,
    chatId: conversation.chatId,
    tag: `waiting-${conversation.chatId}-${since.getTime()}`,
    url: `/?chat=${encodeURIComponent(conversation.chatId)}#inbox`,
  };
}

export async function clearAttendantWait(userId: string, chatId: string, repliedAt: Date) {
  await Conversation.updateOne(
    {
      userId,
      chatId,
      state: { $in: WAITING_STATES },
      $or: [{ attendantWaitingSince: null }, { attendantWaitingSince: { $lte: repliedAt } }],
    },
    { $set: { attendantWaitingSince: null, attendantAlertedAt: null } },
  );
}

export async function scanWaitingAlerts({
  emit,
  now = new Date(),
  reportError,
}: {
  emit: WaitingAlertEmitter;
  now?: Date;
  reportError?: WaitingAlertErrorReporter;
}) {
  const accounts = await Settings.find()
    .select('userId waitingAlertEnabled waitingAlertMinutes')
    .lean();
  let created = 0;

  for (const account of accounts) {
    const userId = String(account.userId);
    await Conversation.updateMany(
      {
        userId,
        state: 'WAITING_HUMAN',
        attendantWaitingSince: { $exists: false },
      },
      { $set: { attendantWaitingSince: now } },
    );
    if (!waitingAlertEnabled(account.waitingAlertEnabled)) continue;
    const minutes = normalizeWaitingAlertMinutes(account.waitingAlertMinutes);
    const cutoff = new Date(now.getTime() - minutes * 60_000);
    const candidates = await Conversation.find({
      userId,
      state: { $in: WAITING_STATES },
      attendantWaitingSince: { $lte: cutoff },
      attendantAlertedAt: null,
    })
      .select('chatId state contactName attendantWaitingSince')
      .lean();

    for (const candidate of candidates) {
      if (
        !isWaitingAlertDue({
          state: candidate.state,
          waitingSince: candidate.attendantWaitingSince,
          alertedAt: null,
          minutes,
          now,
        })
      )
        continue;
      const claimed = await Conversation.findOneAndUpdate(
        {
          _id: candidate._id,
          userId,
          state: { $in: WAITING_STATES },
          attendantWaitingSince: candidate.attendantWaitingSince,
          attendantAlertedAt: null,
        },
        { $set: { attendantAlertedAt: now } },
        { new: true },
      ).lean();
      if (!claimed) continue;

      let notification;
      let payload: PushPayload;
      try {
        payload = waitingAlertNotification(claimed, now);
        notification = await createNotification(userId, payload, 'waiting');
        created++;
      } catch (error) {
        await Conversation.updateOne(
          {
            _id: candidate._id,
            userId,
            attendantWaitingSince: candidate.attendantWaitingSince,
          },
          { $unset: { attendantAlertedAt: 1 } },
        );
        reportError?.(error, 'Waiting alert notification could not be created');
        continue;
      }

      try {
        emit(userId, 'notification.created', notification);
      } catch (error) {
        reportError?.(error, 'Waiting alert event could not be emitted');
      }
      void sendNotificationToUser(userId, payload, (error) =>
        reportError?.(error, 'Waiting alert push delivery failed'),
      ).catch((error) => reportError?.(error, 'Waiting alert push could not be sent'));
    }
  }
  return created;
}

export function startWaitingAlerts(
  emit: WaitingAlertEmitter,
  reportError?: WaitingAlertErrorReporter,
) {
  if (timer) return;
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await scanWaitingAlerts({ emit, reportError });
    } catch (error) {
      reportError?.(error, 'Waiting alert scan failed');
    } finally {
      running = false;
    }
  };
  void run();
  timer = setInterval(() => void run(), WAITING_ALERT_INTERVAL_MS);
  timer.unref();
}

export function stopWaitingAlerts() {
  if (timer) clearInterval(timer);
  timer = undefined;
}
