import { AutomationJob, Conversation, Settings, WhatsappSession, userSettings } from './models.js';
import { waha, canonicalChatId, privateChat, type WahaMessage } from './waha.js';
import { decide, describeImage, transcribe } from './ai.js';
import { canAutomate, matchCommand } from './rules.js';
import { withAutomaticFooter } from './automaticFooter.js';
import { isAttendantAvailable } from './attendantSchedule.js';
import { config } from './config.js';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { recordAnalyticsEvent, type AnalyticsKind } from './analytics.js';
import { createTypingPresence } from './typingPresence.js';
import {
  createNotification,
  handoffNotification,
  sendNotificationToUser,
} from './notifications.js';
let app: FastifyInstance;
const typing = createTypingPresence(waha.setTyping, (error) =>
  app?.log.warn({ err: error }, 'WhatsApp typing presence could not be updated'),
);
export function setEmitter(server: FastifyInstance) {
  app = server;
}
export function emit(userId: string, event: string, data: unknown) {
  app?.websocketServer?.clients.forEach((client: any) => {
    if (client.readyState === 1 && client.userId === userId)
      client.send(JSON.stringify({ event, data }));
  });
}
async function track(
  userId: string,
  conversation: { _id: unknown; metricsCycleId?: string | null },
  kind: AnalyticsKind,
  eventKey: string,
) {
  try {
    await recordAnalyticsEvent(userId, conversation, kind, eventKey);
  } catch (error) {
    app?.log.error({ err: error, userId, kind }, 'Analytics event could not be saved');
  }
}
export async function enqueue(
  userId: string,
  conversationId: string,
  kind: 'debounce_reply' | 'inactivity_warning' | 'inactivity_close',
  version: number,
  dueAt: Date,
) {
  await AutomationJob.updateOne(
    { dedupeKey: `${conversationId}:${kind}:${version}` },
    {
      $setOnInsert: {
        userId,
        conversationId,
        kind,
        dueAt,
        status: 'pending',
        dedupeKey: `${conversationId}:${kind}:${version}`,
        payload: { version },
      },
    },
    { upsert: true },
  );
}
const availableLease = () => ({
  $or: [{ sendLeaseUntil: { $exists: false } }, { sendLeaseUntil: { $lte: new Date() } }],
});
async function afterLease(filter: Record<string, unknown>, update: Record<string, unknown>) {
  for (let attempt = 0; attempt < 140; attempt++) {
    const value = await Conversation.findOneAndUpdate({ ...filter, ...availableLease() }, update, {
      new: true,
    });
    if (value) return value;
    const exists = await Conversation.exists(filter);
    if (!exists) throw new Error('Conversa não encontrada');
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('Conversa ocupada por envio automático');
}
async function releaseLease(conversationId: unknown) {
  await Conversation.updateOne({ _id: conversationId }, { $unset: { sendLeaseUntil: 1 } });
}
export async function send(userId: string, chatId: string, text: string, trackActivity = true) {
  const session = await WhatsappSession.findOne({ userId });
  if (!session) throw new Error('Sessão ausente');
  await Conversation.updateOne(
    { userId, chatId },
    { $set: { outboundPendingUntil: new Date(Date.now() + 30000) } },
  );
  try {
    const result = await waha.sendText(session.wahaSessionName, chatId, text);
    if (result.id)
      await Conversation.updateOne(
        { userId, chatId },
        {
          $push: { recentOutboundIds: { $each: [result.id], $slice: -100 } },
          $unset: { outboundPendingUntil: 1 },
        },
      );
    else await Conversation.updateOne({ userId, chatId }, { $unset: { outboundPendingUntil: 1 } });
    if (trackActivity && result.id) {
      try {
        const conversation = await Conversation.findOne({ userId, chatId }).select(
          '_id metricsCycleId',
        );
        if (conversation) await track(userId, conversation, 'activity', `message:${result.id}`);
      } catch (error) {
        app?.log.error({ err: error, userId }, 'Analytics conversation could not be loaded');
      }
    }
    emit(userId, 'conversation.new-message', { chatId });
    return result;
  } catch (error) {
    await Conversation.updateOne({ userId, chatId }, { $unset: { outboundPendingUntil: 1 } });
    throw error;
  }
}
async function sendStateNotice(
  userId: string,
  chatId: string,
  message: string,
  kind: 'takeover' | 'close',
) {
  if (!message) return true;
  try {
    await send(userId, chatId, message, false);
    return true;
  } catch (error) {
    app?.log.warn(
      { err: error, userId, chatId, kind },
      'Conversation state changed but notice delivery failed',
    );
    return false;
  }
}
export async function takeover(
  userId: string,
  chatId: string,
  assignedTo = 'account',
  sendNotice = true,
) {
  if (!privateChat(chatId)) throw new Error('Chat inválido');
  const settings = await userSettings(userId);
  await Conversation.updateOne(
    { userId, chatId },
    { $setOnInsert: { userId, chatId, contactId: chatId } },
    { upsert: true },
  );
  const previous = await Conversation.findOne({ userId, chatId }).select('state');
  const conversation = await afterLease(
    { userId, chatId },
    {
      $set: { state: 'HUMAN', assignedTo, handoffReason: '', inactivityStage: 'none' },
      $inc: { conversationVersion: 1 },
    },
  );
  if (!conversation) throw new Error('Conversa não encontrada');
  if (previous?.state !== 'HUMAN')
    await track(
      userId,
      conversation,
      'human_takeover',
      `takeover:${conversation.metricsCycleId || conversation._id}`,
    );
  await AutomationJob.updateMany(
    { userId, conversationId: conversation._id, status: 'pending' },
    { $set: { status: 'cancelled' } },
  );
  typing.stop(userId, chatId);
  emit(userId, 'conversation.updated', conversation);
  const noticeSent = sendNotice
    ? await sendStateNotice(userId, chatId, settings.assumeMessage, 'takeover')
    : true;
  return { ...conversation.toObject(), noticeSent };
}
export async function close(userId: string, chatId: string, reason = 'manual', sendNotice = true) {
  const settings = await userSettings(userId);
  const conversation = await afterLease(
    { userId, chatId },
    {
      $set: {
        state: 'AI',
        assignedTo: '',
        metricsCycleId: randomUUID(),
        closedAt: new Date(),
        closedReason: reason,
        lastHandledMessageId: undefined,
        inactivityStage: 'none',
        warningDueAt: null,
        closeDueAt: null,
        clarificationCount: 0,
        pendingMessageIds: [],
      },
      $inc: { conversationVersion: 1 },
    },
  );
  if (!conversation) throw new Error('Conversa não encontrada');
  conversation.lastHandledMessageId = conversation.lastIncomingMessageId;
  await conversation.save();
  await AutomationJob.updateMany(
    { userId, conversationId: conversation._id, status: 'pending' },
    { $set: { status: 'cancelled' } },
  );
  typing.stop(userId, chatId);
  emit(userId, 'conversation.updated', conversation);
  const noticeSent = sendNotice
    ? await sendStateNotice(userId, chatId, settings.closeMessage, 'close')
    : true;
  return { ...conversation.toObject(), noticeSent };
}
async function quotedChat(message: WahaMessage, sessionName: string, currentChat: string) {
  const quote = message.replyTo || message.quotedMsg || (message._data as any)?.quotedMsg;
  const id = typeof quote === 'string' ? quote : quote?.id;
  const chat = typeof quote === 'string' ? '' : quote?.chatId;
  if (chat && chat !== currentChat) return '';
  if (!id) return '';
  const history = await waha.messages(sessionName, currentChat, 100);
  return history.some((item) => item.id === id && !item.fromMe) ? currentChat : '';
}
export async function onWahaEvent(event: any) {
  const name = String(event.session || event.payload?.session || '');
  const session = await WhatsappSession.findOne({ wahaSessionName: name });
  if (!session) return;
  const userId = String(session.userId);
  if (event.event === 'session.status') {
    const status = String(event.payload?.status || 'UNKNOWN');
    await WhatsappSession.updateOne(
      { _id: session._id },
      {
        $set: {
          status,
          lastConnectedAt: status === 'WORKING' ? new Date() : session.lastConnectedAt,
        },
      },
    );
    emit(userId, 'session.status', { status });
    return;
  }
  if (event.event !== 'message' && event.event !== 'message.any') return;
  const m: WahaMessage = event.payload || {};
  const chatId = canonicalChatId(m);
  if (!privateChat(chatId) || !m.id) return;
  const settings = await userSettings(userId);
  const conversation = await Conversation.findOneAndUpdate(
    { userId, chatId, recentEventIds: { $ne: m.id } },
    { $setOnInsert: { userId, chatId, contactId: chatId }, $addToSet: { recentEventIds: m.id } },
    { upsert: true, new: true },
  ).catch(async (error: any) => {
    if (error.code === 11000) return null;
    throw error;
  });
  if (!conversation) return;
  if (conversation.recentEventIds.length > 100)
    await Conversation.updateOne(
      { _id: conversation._id },
      { $set: { recentEventIds: conversation.recentEventIds.slice(-100) } },
    );
  if (m.fromMe) {
    typing.stop(userId, chatId);
    if (
      conversation.recentOutboundIds.includes(m.id) ||
      (conversation.outboundPendingUntil && conversation.outboundPendingUntil > new Date())
    )
      return;
    await track(userId, conversation, 'activity', `message:${m.id}`);
    const command = String(m.body || '')
      .trim()
      .toLowerCase();
    if (settings.commandAssume.includes(command) || settings.commandClose.includes(command)) {
      const matched = matchCommand(
        command,
        settings.commandAssume,
        settings.commandClose,
        true,
        await quotedChat(m, session.wahaSessionName, chatId),
        chatId,
      );
      if (matched === 'assume') await takeover(userId, chatId, 'external_phone');
      else if (matched === 'close') await close(userId, chatId, 'command');
      return;
    }
    if (settings.manualPhoneBehavior === 'AUTO_TAKEOVER' && conversation.state !== 'HUMAN')
      await takeover(userId, chatId, 'external_phone', false);
    else if (settings.manualPhoneBehavior === 'TEMP_PAUSE')
      await Conversation.updateOne(
        { _id: conversation._id },
        {
          $set: {
            temporaryPauseUntil: new Date(Date.now() + settings.temporaryPauseMinutes * 60000),
          },
          $inc: { conversationVersion: 1 },
        },
      );
    const latest = await Conversation.findById(conversation._id);
    if (latest?.state === 'HUMAN') {
      const due = new Date(Date.now() + settings.inactivityHours * 3600000);
      const scheduled = await Conversation.findOneAndUpdate(
        { _id: conversation._id },
        {
          $set: {
            lastAgentMessageAt: new Date(),
            warningDueAt: due,
            inactivityStage: 'waiting_warning',
          },
          $inc: { conversationVersion: 1 },
        },
        { new: true },
      );
      if (scheduled)
        await enqueue(
          userId,
          String(conversation._id),
          'inactivity_warning',
          scheduled.conversationVersion,
          due,
        );
    }
    emit(userId, 'conversation.new-message', { chatId });
    return;
  }
  await track(userId, conversation, 'activity', `message:${m.id}`);
  const now = new Date();
  const updated = await Conversation.findOneAndUpdate(
    { _id: conversation._id },
    {
      $set: {
        lastIncomingMessageId: m.id,
        inactivityStage: 'none',
        warningDueAt: null,
        closeDueAt: null,
      },
      $inc: { conversationVersion: 1 },
    },
    { new: true },
  );
  if (!updated) return;
  await AutomationJob.updateMany(
    { userId, conversationId: conversation._id, status: 'pending' },
    { $set: { status: 'cancelled' } },
  );
  emit(userId, 'conversation.new-message', { chatId });
  if (
    !canAutomate(
      {
        state: updated.state as any,
        automationEnabled: settings.automationEnabled,
        temporaryPauseUntil: updated.temporaryPauseUntil,
        closedAt: updated.closedAt,
        messageTimestamp: m.timestamp,
        version: updated.conversationVersion,
        expectedVersion: updated.conversationVersion,
      },
      now,
    )
  ) {
    typing.stop(userId, chatId);
    return;
  }
  await Conversation.updateOne(
    { _id: updated._id },
    { $push: { pendingMessageIds: { $each: [m.id], $slice: -30 } } },
  );
  await enqueue(
    userId,
    String(updated._id),
    'debounce_reply',
    updated.conversationVersion,
    new Date(Date.now() + settings.responseDelaySeconds * 1000),
  );
  typing.start(userId, session.wahaSessionName, chatId, updated.conversationVersion);
}
async function processJob(job: any) {
  const userId = String(job.userId);
  const c = await Conversation.findOne({ _id: job.conversationId, userId });
  if (!c || c.conversationVersion !== job.payload.version) {
    if (c && job.kind === 'debounce_reply') typing.stop(userId, c.chatId, job.payload.version);
    return;
  }
  const settings = await userSettings(userId);
  if (job.kind === 'debounce_reply') {
    if (
      !canAutomate({
        state: c.state as any,
        automationEnabled: settings.automationEnabled,
        temporaryPauseUntil: c.temporaryPauseUntil,
        version: c.conversationVersion,
        expectedVersion: job.payload.version,
      })
    ) {
      typing.stop(userId, c.chatId, job.payload.version);
      return;
    }
    const session = await WhatsappSession.findOne({ userId });
    if (!session) {
      typing.stop(userId, c.chatId, job.payload.version);
      return;
    }
    typing.start(userId, session.wahaSessionName, c.chatId, job.payload.version);
    try {
      let messages = await waha.messages(
        session.wahaSessionName,
        c.chatId,
        settings.historyLimit + 30,
      );
      messages = [...messages].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
      const pendingIds = new Set(c.pendingMessageIds);
      const pending = messages.filter((x) => !x.fromMe && x.id && pendingIds.has(x.id));
      if (!pending.length) {
        throw new Error('Mensagens pendentes indisponíveis no WAHA');
      }
      const receivedAt = pending.at(-1)?.timestamp
        ? new Date(pending.at(-1)!.timestamp! * 1000)
        : new Date();
      if (
        settings.attendantAvailable &&
        settings.attendantScheduleEnabled &&
        !isAttendantAvailable(settings, receivedAt, config.BUSINESS_TIME_ZONE)
      ) {
        await handoff(c, 'Fora do horário de atendimento', settings, receivedAt);
        return;
      }
      let question = '';
      const imageDescriptions = new Map(
        c.imageDescriptions.map((item) => [item.messageId, item.description]),
      );
      for (const m of pending) {
        if (m.body) question += `\n${m.body}`;
        const mime = String(m.media?.mimetype || '')
          .split(';')[0]
          .toLowerCase();
        const isImage = m.type === 'image' || mime.startsWith('image/');
        const isAudio = m.type === 'audio' || mime.startsWith('audio/');
        if (isImage) {
          try {
            let description = imageDescriptions.get(m.id);
            if (!description) {
              if (!m.media?.url) throw new Error('URL da imagem indisponível no WAHA');
              const image = await waha.media(m.media.url, 10 * 1024 * 1024);
              description = await describeImage(image.bytes, mime || image.type, m.body || '');
              if (m.id) {
                imageDescriptions.set(m.id, description);
                await Conversation.updateOne(
                  { _id: c._id },
                  {
                    $push: {
                      imageDescriptions: { $each: [{ messageId: m.id, description }], $slice: -10 },
                    },
                  },
                );
              }
            }
            question += `\n[Descrição da imagem enviada pelo cliente, não verificada: ${description}]`;
          } catch (error) {
            app?.log.warn({ err: error, conversationId: String(c._id) }, 'Image analysis failed');
            await handoff(c, 'Não foi possível analisar a imagem', settings);
            return;
          }
        } else if (isAudio && m.media?.url) {
          const audio = await waha.media(m.media.url);
          question += `\n[Áudio transcrito] ${await transcribe(userId, audio.bytes, mime || audio.type)}`;
        }
      }
      if (!question.trim()) {
        await handoff(c, 'Mídia não suportada', settings);
        return;
      }
      const history = messages
        .filter((x) => !x.id || !pendingIds.has(x.id))
        .slice(-settings.historyLimit)
        .map((x) => {
          const description = x.id && imageDescriptions.get(x.id);
          return description
            ? {
                ...x,
                body: `${x.body || ''} [Descrição de imagem enviada pelo cliente, não verificada: ${description}]`,
              }
            : x;
        });
      const decision = await decide(userId, question, history, c.clarificationCount);
      const current = await Conversation.findOne({
        _id: c._id,
        userId,
        conversationVersion: job.payload.version,
        state: 'AI',
      });
      if (!current) return;
      if (decision.action === 'handoff') {
        await handoff(current, decision.reason, settings);
        return;
      }
      if (
        decision.action === 'reply' ||
        decision.action === 'clarify' ||
        decision.action === 'date_reply' ||
        decision.action === 'time_reply'
      ) {
        if (!decision.message.trim()) throw new Error('IA retornou mensagem vazia');
        const claimed = await Conversation.findOneAndUpdate(
          {
            _id: c._id,
            userId,
            state: 'AI',
            conversationVersion: job.payload.version,
            ...availableLease(),
          },
          { $set: { sendLeaseUntil: new Date(Date.now() + 30000) } },
          { new: true },
        );
        if (!claimed) return;
        try {
          job.payload = { ...job.payload, sendStarted: true };
          job.markModified('payload');
          await job.save();
          await send(
            userId,
            c.chatId,
            withAutomaticFooter(decision.message, settings.automaticReplyFooter),
          );
          await track(userId, claimed, 'ai_reply', `ai:${job._id}`);
          await Conversation.updateOne(
            { _id: c._id, userId },
            {
              $set: { lastHandledMessageId: pending.at(-1)?.id },
              $pullAll: { pendingMessageIds: pending.map((x) => x.id) },
              $inc: { clarificationCount: decision.action === 'clarify' ? 1 : 0 },
            },
          );
        } finally {
          await releaseLease(c._id);
        }
      }
      return;
    } finally {
      typing.stop(userId, c.chatId, job.payload.version);
    }
  }
  if (c.state !== 'HUMAN') return;
  if (job.kind === 'inactivity_warning' && c.inactivityStage === 'waiting_warning') {
    const claimed = await Conversation.findOneAndUpdate(
      {
        _id: c._id,
        userId,
        state: 'HUMAN',
        inactivityStage: 'waiting_warning',
        conversationVersion: job.payload.version,
        ...availableLease(),
      },
      { $set: { sendLeaseUntil: new Date(Date.now() + 30000) } },
      { new: true },
    );
    if (!claimed) return;
    try {
      await send(
        userId,
        c.chatId,
        withAutomaticFooter(settings.inactivityWarningMessage, settings.automaticReplyFooter),
      );
      const due = new Date(Date.now() + settings.inactivityHours * 3600000);
      const updated = await Conversation.findOneAndUpdate(
        { _id: c._id, userId, state: 'HUMAN', conversationVersion: job.payload.version },
        { $set: { inactivityStage: 'waiting_close', closeDueAt: due } },
        { new: true },
      );
      if (updated)
        await enqueue(userId, String(c._id), 'inactivity_close', updated.conversationVersion, due);
    } finally {
      await releaseLease(c._id);
    }
    return;
  }
  if (job.kind === 'inactivity_close' && c.inactivityStage === 'waiting_close') {
    const claimed = await Conversation.findOneAndUpdate(
      {
        _id: c._id,
        userId,
        state: 'HUMAN',
        inactivityStage: 'waiting_close',
        conversationVersion: job.payload.version,
        ...availableLease(),
      },
      { $set: { sendLeaseUntil: new Date(Date.now() + 30000) } },
      { new: true },
    );
    if (!claimed) return;
    try {
      await send(
        userId,
        c.chatId,
        withAutomaticFooter(settings.inactivityClosingMessage, settings.automaticReplyFooter),
      );
      const closed = await Conversation.findOneAndUpdate(
        { _id: c._id, userId, state: 'HUMAN', conversationVersion: job.payload.version },
        {
          $set: {
            state: 'AI',
            assignedTo: '',
            metricsCycleId: randomUUID(),
            closedAt: new Date(),
            closedReason: 'inactivity',
            lastHandledMessageId: c.lastIncomingMessageId,
            inactivityStage: 'none',
            warningDueAt: null,
            closeDueAt: null,
            clarificationCount: 0,
            pendingMessageIds: [],
          },
          $inc: { conversationVersion: 1 },
        },
        { new: true },
      );
      if (closed) emit(userId, 'conversation.updated', closed);
    } finally {
      await releaseLease(c._id);
    }
  }
}
async function handoff(c: any, reason: string, settings: any, receivedAt = new Date()) {
  const updated = await Conversation.findOneAndUpdate(
    { _id: c._id, userId: c.userId, state: 'AI', conversationVersion: c.conversationVersion },
    {
      $set: {
        state: 'WAITING_HUMAN',
        handoffReason: reason,
        sendLeaseUntil: new Date(Date.now() + 30000),
      },
      $inc: { conversationVersion: 1 },
    },
    { new: true },
  );
  if (!updated) return;
  await track(
    String(c.userId),
    updated,
    'handoff',
    `handoff:${updated.metricsCycleId || updated._id}`,
  );
  await Conversation.updateOne({ _id: c._id }, { $set: { pendingMessageIds: [] } });
  try {
    await send(
      String(c.userId),
      c.chatId,
      withAutomaticFooter(
        isAttendantAvailable(settings, receivedAt, config.BUSINESS_TIME_ZONE)
          ? settings.handoffMessage
          : settings.unavailableMessage,
        settings.automaticReplyFooter,
      ),
    );
  } finally {
    await releaseLease(c._id);
  }
  emit(String(c.userId), 'handoff.requested', updated);
  const push = handoffNotification(c.chatId, updated.handoffReason);
  const notification = await createNotification(String(c.userId), push);
  emit(String(c.userId), 'notification.created', notification);
  void sendNotificationToUser(String(c.userId), push, (error, status) =>
    app?.log.warn(
      { err: error, status, userId: String(c.userId) },
      'Push notification delivery failed',
    ),
  ).catch((error) =>
    app?.log.warn({ err: error, userId: String(c.userId) }, 'Push notification could not be sent'),
  );
}
async function markFailedJobHandoff(job: any, reason: string) {
  const updated = await Conversation.findOneAndUpdate(
    { _id: job.conversationId, userId: job.userId, state: 'AI' },
    {
      $set: { state: 'WAITING_HUMAN', handoffReason: reason, pendingMessageIds: [] },
      $inc: { conversationVersion: 1 },
    },
    { new: true },
  );
  if (updated) {
    await track(
      String(job.userId),
      updated,
      'handoff',
      `handoff:${updated.metricsCycleId || updated._id}`,
    );
    const push = handoffNotification(updated.chatId, updated.handoffReason);
    const notification = await createNotification(String(job.userId), push);
    emit(String(job.userId), 'notification.created', notification);
    void sendNotificationToUser(String(job.userId), push, (error, status) =>
      app?.log.warn(
        { err: error, status, userId: String(job.userId) },
        'Push notification delivery failed',
      ),
    ).catch((error) =>
      app?.log.warn(
        { err: error, userId: String(job.userId) },
        'Push notification could not be sent',
      ),
    );
  }
}
let timer: NodeJS.Timeout | undefined;
export function startJobs() {
  timer = setInterval(async () => {
    try {
      const expired = new Date(Date.now() - 120000);
      const stale = await AutomationJob.find({ status: 'processing', lockedAt: { $lt: expired } });
      for (const old of stale) {
        if (old.payload?.sendStarted) {
          old.status = 'failed';
          await markFailedJobHandoff(old, 'Envio automático sem confirmação após reinício');
        } else old.status = 'pending';
        await old.save();
      }
      const job = await AutomationJob.findOneAndUpdate(
        { status: 'pending', dueAt: { $lte: new Date() } },
        { $set: { status: 'processing', lockedAt: new Date() }, $inc: { attempts: 1 } },
        { sort: { dueAt: 1 }, new: true },
      );
      if (!job) return;
      try {
        await processJob(job);
        job.status = 'done';
      } catch (error) {
        app.log.error({ err: error, jobId: String(job._id) }, 'Job failed');
        if (job.payload?.sendStarted) {
          job.status = 'failed';
          await markFailedJobHandoff(job, 'Envio automático sem confirmação');
          emit(String(job.userId), 'handoff.requested', { chatId: '' });
        } else {
          job.status = job.attempts < 3 ? 'pending' : 'failed';
          job.dueAt = new Date(Date.now() + Math.min(job.attempts, 3) * 30000);
        }
      }
      await job.save();
    } catch (error) {
      app.log.error(error);
    }
  }, 1000);
  timer.unref();
}
export function stopJobs() {
  if (timer) clearInterval(timer);
  typing.stopAll();
}
