import {
  AutomationJob,
  Conversation,
  CustomerAddress,
  Order,
  Settings,
  StandaloneDelivery,
  WhatsappSession,
  userSettings,
} from '../db/models.js';
import {
  waha,
  canonicalChatId,
  contactNameFromMessage,
  messageLocation,
  privateChat,
  type WahaLocation,
  type WahaMessage,
} from '../integrations/waha.js';
import { decide, describeImage, transcribe } from '../ai.js';
import { canAutomate, canRunInactivity, matchCommand } from './rules.js';
import { withAutomaticFooter } from '../utils/automaticFooter.js';
import { isAttendantAvailable } from './attendantSchedule.js';
import type { PushPayload } from './notifications.js';
import {
  applyLocationAddress,
  buildOrderNotification,
  buildOrderSummary,
  canQuoteDelivery,
  formatDeliveryQuoteLine,
  formatOrderAddress,
  hasDeliveryAddress,
  hasUberAddress,
  isOrderDraftFresh,
  type DeliveryQuote,
  type ExistingOrder,
  type OrderAddress,
  type OrderContext,
  type OrderDraft,
  type OrderFulfillment,
} from './orders.js';
import { applyOrderTurn } from './orderFlow.js';
import { config } from '../config.js';
import { reverseGeocode } from '../integrations/geocode.js';
import { nextSequence } from '../db/sequences.js';
import {
  applyUberDeliveryToOrder,
  getUberDelivery,
  isUberConfigured,
  quoteUberDelivery,
} from '../delivery/uberDirect.js';
import { deliveryNotices } from '../delivery/statusNotice.js';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { recordAnalyticsEvent, type AnalyticsKind } from './analytics.js';
import { createTypingPresence } from './typingPresence.js';
import {
  createNotification,
  handoffNotification,
  sendNotificationToUser,
  teamNotificationEnabled,
} from './notifications.js';
import { clearAttendantWait } from './waitingAlerts.js';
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
function buildOrderContext(
  settings: any,
  draft?: OrderDraft | null,
  savedAddress?: OrderAddress | null,
  existingOrder?: ExistingOrder | null,
): OrderContext | undefined {
  if (!settings.ordersEnabled) return undefined;
  const deliveryEnabled = settings.orderDeliveryEnabled !== false;
  const pickupEnabled = settings.orderPickupEnabled !== false;
  if (!deliveryEnabled && !pickupEnabled) return undefined;
  return {
    enabled: true,
    deliveryEnabled,
    pickupEnabled,
    draft: draft ?? null,
    savedAddress: savedAddress ?? null,
    existingOrder: existingOrder ?? null,
    deliveryQuoteEnabled: !!settings.deliveryQuoteEnabled,
    deliveryQuoteConfigured:
      !!settings.deliveryQuoteEnabled &&
      isUberConfigured(settings) &&
      hasUberAddress(settings.storeAddress),
    defaultCity: String(settings.storeAddress?.city || '').trim(),
    defaultState: String(settings.storeAddress?.state || 'MS')
      .trim()
      .toUpperCase(),
  };
}

async function claimConversation(userId: string, conversationId: unknown, version: number) {
  return Conversation.findOneAndUpdate(
    {
      _id: conversationId,
      userId,
      state: 'AI',
      conversationVersion: version,
      ...availableLease(),
    },
    { $set: { sendLeaseUntil: new Date(Date.now() + 30000) } },
    { new: true },
  );
}
async function deliverClaimed(
  userId: string,
  chatId: string,
  job: any,
  text: string,
  settings: any,
  claimed: any,
) {
  job.payload = { ...job.payload, sendStarted: true };
  job.markModified('payload');
  await job.save();
  await send(userId, chatId, withAutomaticFooter(text, settings.automaticReplyFooter));
  await track(userId, claimed, 'ai_reply', `ai:${job._id}`);
}
async function claimAndSend(userId: string, chatId: string, job: any, text: string, settings: any) {
  const claimed = await claimConversation(userId, job.conversationId, job.payload.version);
  if (!claimed) return null;
  try {
    await deliverClaimed(userId, chatId, job, text, settings, claimed);
    return claimed;
  } finally {
    await releaseLease(claimed._id);
  }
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
        attendantWaitingSince: null,
        attendantAlertedAt: null,
      },
      $unset: { orderDraft: 1 },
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
  const contactName = m.fromMe ? '' : contactNameFromMessage(m);
  const update: Record<string, any> = {
    $setOnInsert: { userId, chatId, contactId: chatId },
    $addToSet: { recentEventIds: m.id },
  };
  if (contactName) update.$set = { contactName };
  const conversation = await Conversation.findOneAndUpdate(
    { userId, chatId, recentEventIds: { $ne: m.id } },
    update,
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
    await clearAttendantWait(
      userId,
      chatId,
      // O timestamp do WhatsApp tem precisão de segundos.
      m.timestamp ? new Date(m.timestamp * 1000 + 999) : new Date(),
    );
    const latest = await Conversation.findById(conversation._id);
    if (latest?.state === 'HUMAN' && settings.automationEnabled) {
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
  const waitStartedAt = m.timestamp ? new Date(m.timestamp * 1000) : now;
  const updated = await Conversation.findOneAndUpdate(
    { _id: conversation._id },
    [
      {
        $set: {
          lastIncomingMessageId: m.id,
          inactivityStage: 'none',
          warningDueAt: null,
          closeDueAt: null,
          conversationVersion: { $add: [{ $ifNull: ['$conversationVersion', 0] }, 1] },
          attendantWaitingSince: {
            $cond: [
              { $in: ['$state', ['WAITING_HUMAN', 'HUMAN']] },
              { $ifNull: ['$attendantWaitingSince', waitStartedAt] },
              null,
            ],
          },
        },
      },
    ],
    { new: true },
  );
  if (!updated) return false;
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
  if (
    job.kind !== 'debounce_reply' &&
    !canRunInactivity(settings.automationEnabled, c.state as any)
  ) {
    await Conversation.updateOne(
      { _id: c._id, userId },
      { $set: { inactivityStage: 'none', warningDueAt: null, closeDueAt: null } },
    );
    return;
  }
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
      let sharedLocation: WahaLocation | null = null;
      const imageDescriptions = new Map(
        c.imageDescriptions.map((item) => [item.messageId, item.description]),
      );
      const audioTranscriptions = new Map(
        (c.audioTranscriptions || []).map((item) => [item.messageId, item.text]),
      );
      for (const m of pending) {
        if (m.body) question += `\n${m.body}`;
        const location = messageLocation(m);
        if (location) sharedLocation = location;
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
          let transcription = m.id ? audioTranscriptions.get(m.id) || '' : '';
          if (!transcription) {
            const audio = await waha.media(m.media.url);
            transcription = await transcribe(userId, audio.bytes, mime || audio.type);
            if (m.id) {
              audioTranscriptions.set(m.id, transcription);
              await Conversation.updateOne(
                { _id: c._id },
                {
                  $push: {
                    audioTranscriptions: {
                      $each: [{ messageId: m.id, text: transcription }],
                      $slice: -10,
                    },
                  },
                },
              );
            }
          }
          question += `\n[Áudio transcrito] ${transcription}`;
        }
      }
      if (sharedLocation) {
        question += `\n[O cliente compartilhou a localização no WhatsApp${
          sharedLocation.name ? ` em ${sharedLocation.name}` : ''
        }${sharedLocation.address ? ` (${sharedLocation.address})` : ''}.]`;
      }
      if (!question.trim()) {
        await handoff(c, 'Mídia não suportada', settings);
        return;
      }
      let locationAddress: OrderAddress | undefined;
      if (sharedLocation && settings.ordersEnabled) {
        const locationFallback =
          '\n[Não foi possível converter a localização em endereço estruturado. Se o cliente também enviou um endereço junto com a localização, use-o; senão, peça rua, número e cidade em texto.]';
        try {
          const geocoded = await reverseGeocode(sharedLocation.latitude, sharedLocation.longitude);
          if (geocoded) {
            locationAddress = {
              street: geocoded.street,
              number: geocoded.number,
              complement: '',
              neighborhood: geocoded.neighborhood,
              city: geocoded.city,
              state: geocoded.state,
              postalCode: geocoded.postalCode,
              reference: '',
            };
            question += `\n[Endereço aproximado da localização: ${formatOrderAddress(
              locationAddress,
            )}.]`;
          } else {
            question += locationFallback;
          }
        } catch (error) {
          app?.log.warn({ err: error, conversationId: String(c._id) }, 'Reverse geocoding failed');
          question += locationFallback;
        }
      }
      const history = messages
        .filter((x) => !x.id || !pendingIds.has(x.id))
        .slice(-settings.historyLimit)
        .map((x) => {
          const description = x.id && imageDescriptions.get(x.id);
          if (description)
            return {
              ...x,
              body: `${x.body || ''} [Descrição de imagem enviada pelo cliente, não verificada: ${description}]`,
            };
          const transcription = x.id && audioTranscriptions.get(x.id);
          return transcription
            ? { ...x, body: `${x.body || ''} [Áudio transcrito] ${transcription}` }
            : x;
        });
      let orderDraft = c.orderDraft
        ? ((c.orderDraft as unknown as { toObject?: () => OrderDraft }).toObject?.() ??
          (c.orderDraft as unknown as OrderDraft))
        : undefined;
      if (orderDraft && !isOrderDraftFresh(orderDraft)) {
        await Conversation.updateOne({ _id: c._id }, { $unset: { orderDraft: 1 } });
        orderDraft = undefined;
      }
      let savedAddress = settings.ordersEnabled
        ? ((await CustomerAddress.findOne({ userId, chatId: c.chatId }).lean())?.address as
            OrderAddress | undefined)
        : undefined;
      if (settings.ordersEnabled && !savedAddress) {
        const previous = await Order.findOne({
          userId,
          chatId: c.chatId,
          fulfillment: 'DELIVERY',
          status: { $in: ['AWAITING_REVIEW', 'CONFIRMED'] },
        })
          .sort({ createdAt: -1 })
          .select('address')
          .lean();
        if (previous?.address) {
          savedAddress = previous.address as OrderAddress;
          try {
            await CustomerAddress.findOneAndUpdate(
              { userId, chatId: c.chatId },
              { $set: { address: savedAddress } },
              { upsert: true },
            );
          } catch (error) {
            app?.log.warn(
              { err: error, userId, conversationId: String(c._id) },
              'Customer address could not be imported from previous order',
            );
          }
        }
      }
      if (settings.ordersEnabled && locationAddress) {
        if (orderDraft && applyLocationAddress(orderDraft, locationAddress)) {
          await Conversation.updateOne(
            { _id: c._id, userId, conversationVersion: c.conversationVersion },
            { $set: { orderDraft } },
          );
        }
        savedAddress = orderDraft?.address ?? locationAddress;
        try {
          await CustomerAddress.findOneAndUpdate(
            { userId, chatId: c.chatId },
            { $set: { address: savedAddress } },
            { upsert: true },
          );
        } catch (error) {
          app?.log.warn(
            { err: error, userId, conversationId: String(c._id) },
            'Customer address could not be saved from shared location',
          );
        }
      }
      const latest = settings.ordersEnabled
        ? await Order.findOne({ userId, chatId: c.chatId })
            .sort({ createdAt: -1 })
            .select('status summary cancelReason createdAt')
            .lean()
        : null;
      const existingOrder: ExistingOrder | null = latest
        ? {
            id: String(latest._id),
            status: latest.status as ExistingOrder['status'],
            summary: latest.summary,
            cancelReason: latest.cancelReason,
            createdAt: ((latest as any).createdAt as Date | undefined)?.toISOString(),
          }
        : null;
      const orderContext = buildOrderContext(
        settings,
        orderDraft ?? null,
        savedAddress ?? null,
        existingOrder,
      );
      const decision = await decide(userId, question, history, c.clarificationCount, orderContext);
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
      if (decision.action === 'order' && orderContext) {
        const existingDraft = orderDraft
          ? ((orderDraft as unknown as { toObject?: () => OrderDraft }).toObject?.() ?? orderDraft)
          : null;
        const previousReply = [...history].reverse().find((message) => message.fromMe)?.body;
        const turn = applyOrderTurn({
          draft: existingDraft,
          decision: decision.order,
          message: decision.message,
          question,
          lastReply: previousReply,
          deliveryEnabled: orderContext.deliveryEnabled,
          pickupEnabled: orderContext.pickupEnabled,
          uberAddressRequired: !!orderContext.deliveryQuoteConfigured,
          savedAddress: orderContext.savedAddress,
          defaultCity: orderContext.defaultCity,
          defaultState: orderContext.defaultState,
          timeZone: config.BUSINESS_TIME_ZONE,
          receivedMessage: settings.orderReceivedMessage,
          receivedMessageEnabled: settings.orderReceivedNotifyEnabled !== false,
        });
        const draft = turn.draft;
        if (draft.fulfillment === 'DELIVERY' && hasDeliveryAddress(draft.address))
          try {
            await CustomerAddress.findOneAndUpdate(
              { userId, chatId: c.chatId },
              { $set: { address: draft.address } },
              { upsert: true },
            );
          } catch (error) {
            app?.log.warn(
              { err: error, userId, conversationId: String(c._id) },
              'Customer address could not be saved',
            );
          }
        let quoteLine = '';
        if (
          canQuoteDelivery({
            fulfillment: draft.fulfillment,
            deliveryEnabled: orderContext.deliveryEnabled,
            deliveryQuoteEnabled: orderContext.deliveryQuoteEnabled,
            deliveryQuoteConfigured: orderContext.deliveryQuoteConfigured,
            address: draft.address,
          })
        ) {
          const current = draft.deliveryQuote;
          const expired =
            !!current?.expiresAt && new Date(current.expiresAt).getTime() < Date.now();
          if (!current || expired) {
            try {
              const quote = await quoteUberDelivery(settings, settings.storeAddress, draft.address);
              draft.deliveryQuote = quote;
              quoteLine = formatDeliveryQuoteLine(quote);
            } catch (error) {
              app?.log.warn(
                { status: (error as any)?.status, conversationId: String(c._id) },
                'Delivery quote failed during order flow',
              );
            }
          }
        }
        const lastHandledMessageId = pending.at(-1)?.id;
        const pendingIdsToPull = pending.map((x) => x.id);
        if (turn.action === 'cancel') {
          if (!(await claimAndSend(userId, c.chatId, job, turn.reply, settings))) return;
          await Conversation.updateOne(
            { _id: c._id, userId },
            {
              $unset: { orderDraft: 1 },
              $set: { lastHandledMessageId },
              $pullAll: { pendingMessageIds: pendingIdsToPull },
            },
          );
          return;
        }
        if (turn.action === 'ask' || turn.action === 'summary') {
          let text = turn.reply;
          if (quoteLine) text += `\n\n${quoteLine}`;
          if (!(await claimAndSend(userId, c.chatId, job, text, settings))) return;
          await Conversation.updateOne(
            { _id: c._id, userId },
            {
              $set: { orderDraft: draft, lastHandledMessageId },
              $pullAll: { pendingMessageIds: pendingIdsToPull },
            },
          );
          return;
        }
        const finalFulfillment = draft.fulfillment as OrderFulfillment;
        const summary = buildOrderSummary(draft, { timeZone: config.BUSINESS_TIME_ZONE });
        let text = turn.reply;
        if (quoteLine) text += `\n\n${quoteLine}`;
        const claimed = await claimConversation(userId, job.conversationId, job.payload.version);
        if (!claimed) return;
        try {
          const existingNumber = await Order.findOne({ userId, draftId: draft.id })
            .select('number')
            .lean();
          const number =
            Number(existingNumber?.number) || (await nextSequence(userId, 'orderSequence'));
          const order = await Order.findOneAndUpdate(
            { userId, draftId: draft.id },
            {
              $setOnInsert: {
                number,
                userId,
                conversationId: c._id,
                chatId: c.chatId,
                contactName: c.contactName || '',
                draftId: draft.id,
                status: 'AWAITING_REVIEW',
                items: draft.items,
                fulfillment: finalFulfillment,
                address: draft.address,
                scheduleText: draft.scheduleText,
                scheduledFor: draft.scheduledFor,
                notes: draft.notes,
                summary,
                quote: draft.deliveryQuote,
              },
            },
            { upsert: true, new: true },
          );
          if (!order) throw new Error('Pedido não pôde ser criado');
          if (text.trim()) await deliverClaimed(userId, c.chatId, job, text, settings, claimed);
          const currentOrder = await Conversation.findOne({
            _id: c._id,
            userId,
            conversationVersion: job.payload.version,
            state: 'AI',
          });
          if (!currentOrder) {
            if (teamNotificationEnabled(settings, 'order')) {
              const push = buildOrderNotification(order, c.contactName);
              const notification = await createNotification(userId, push, 'order');
              emit(userId, 'notification.created', notification);
              void sendNotificationToUser(userId, push, (error, status) =>
                app?.log.warn(
                  { err: error, status, userId },
                  'Order push notification delivery failed',
                ),
              ).catch((error) =>
                app?.log.warn({ err: error, userId }, 'Order push notification delivery failed'),
              );
            }
            return;
          }
          let handedOff = false;
          try {
            handedOff = await handoff(
              currentOrder,
              'Pedido aguardando confirmação',
              settings,
              receivedAt,
              {
                sendNotice: !isAttendantAvailable(settings, receivedAt, config.BUSINESS_TIME_ZONE),
                notification: buildOrderNotification(order, currentOrder.contactName),
                notificationKind: 'order',
                eventKind: 'order',
                clearOrderDraft: true,
              },
            );
          } catch (error) {
            app?.log.warn(
              { err: error, orderId: String(order._id) },
              'Order handoff failed; creating fallback notification',
            );
          }
          if (!handedOff && teamNotificationEnabled(settings, 'order')) {
            const push = buildOrderNotification(order, currentOrder.contactName);
            const notification = await createNotification(userId, push, 'order');
            emit(userId, 'notification.created', notification);
            void sendNotificationToUser(userId, push, (error, status) =>
              app?.log.warn(
                { err: error, status, userId },
                'Order push notification delivery failed',
              ),
            ).catch((error) =>
              app?.log.warn({ err: error, userId }, 'Order push notification delivery failed'),
            );
          }
          emit(userId, 'order.created', order);
        } finally {
          await releaseLease(c._id);
        }
        return;
      }
      if (
        decision.action === 'reply' ||
        decision.action === 'clarify' ||
        decision.action === 'date_reply' ||
        decision.action === 'time_reply'
      ) {
        if (!decision.message.trim()) throw new Error('IA retornou mensagem vazia');
        const claimed = await claimAndSend(userId, c.chatId, job, decision.message, settings);
        if (!claimed) return;
        await Conversation.updateOne(
          { _id: c._id, userId },
          {
            $set: { lastHandledMessageId: pending.at(-1)?.id },
            $pullAll: { pendingMessageIds: pending.map((x) => x.id) },
            $inc: { clarificationCount: decision.action === 'clarify' ? 1 : 0 },
          },
        );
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
            attendantWaitingSince: null,
            attendantAlertedAt: null,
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
type HandoffOptions = {
  sendNotice?: boolean;
  notification?: PushPayload;
  notificationKind?: 'handoff' | 'order';
  eventKind?: 'handoff' | 'order';
  clearOrderDraft?: boolean;
};
async function handoff(
  c: any,
  reason: string,
  settings: any,
  receivedAt = new Date(),
  options: HandoffOptions = {},
) {
  const handoffAt = new Date();
  const update: Record<string, unknown> = {
    $set: {
      state: 'WAITING_HUMAN',
      handoffReason: reason,
      attendantWaitingSince: handoffAt,
      attendantAlertedAt: null,
      sendLeaseUntil: new Date(Date.now() + 30000),
    },
    $inc: { conversationVersion: 1 },
  };
  if (options.clearOrderDraft) update.$unset = { orderDraft: 1 };
  const updated = await Conversation.findOneAndUpdate(
    { _id: c._id, userId: c.userId, state: 'AI', conversationVersion: c.conversationVersion },
    update,
    { new: true },
  );
  if (!updated) return false;
  await track(
    String(c.userId),
    updated,
    'handoff',
    `handoff:${updated.metricsCycleId || updated._id}`,
  );
  await Conversation.updateOne({ _id: c._id }, { $set: { pendingMessageIds: [] } });
  try {
    if (options.sendNotice !== false)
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
  emit(
    String(c.userId),
    'handoff.requested',
    options.eventKind === 'order' ? { ...updated.toObject(), kind: 'order' } : updated,
  );
  const notificationKind = options.notificationKind || 'handoff';
  if (teamNotificationEnabled(settings, notificationKind)) {
    const push =
      options.notification ||
      handoffNotification(c.chatId, updated.handoffReason, updated.contactName);
    const notification = await createNotification(String(c.userId), push, notificationKind);
    emit(String(c.userId), 'notification.created', notification);
    void sendNotificationToUser(String(c.userId), push, (error, status) =>
      app?.log.warn(
        { err: error, status, userId: String(c.userId) },
        'Push notification delivery failed',
      ),
    ).catch((error) =>
      app?.log.warn(
        { err: error, userId: String(c.userId) },
        'Push notification could not be sent',
      ),
    );
  }
  return true;
}

async function markFailedJobHandoff(job: any, reason: string) {
  const handoffAt = new Date();
  const updated = await Conversation.findOneAndUpdate(
    { _id: job.conversationId, userId: job.userId, state: 'AI' },
    {
      $set: {
        state: 'WAITING_HUMAN',
        handoffReason: reason,
        pendingMessageIds: [],
        attendantWaitingSince: handoffAt,
        attendantAlertedAt: null,
      },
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
    const settings = await userSettings(String(job.userId));
    if (teamNotificationEnabled(settings, 'handoff')) {
      const push = handoffNotification(updated.chatId, updated.handoffReason, updated.contactName);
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
}
let timer: NodeJS.Timeout | undefined;
let deliveryTimer: NodeJS.Timeout | undefined;
let deliveryPolling = false;
async function notifyDeliveryStatus(userId: string, notices: ReturnType<typeof deliveryNotices>) {
  if (!notices) return;
  if (notices.customerMessage)
    await send(userId, notices.chatId, notices.customerMessage).catch((error) =>
      app?.log.warn({ err: error }, 'Delivery status notice failed'),
    );
  if (!notices.team) return;
  const notification = await createNotification(userId, notices.team, 'delivery');
  emit(userId, 'notification.created', notification);
  void sendNotificationToUser(userId, notices.team, (error, status) =>
    app?.log.warn({ err: error, status }, 'Delivery push notification failed'),
  ).catch((error) => app?.log.warn({ err: error }, 'Delivery push notification failed'));
}

async function pollActiveDeliveries() {
  if (deliveryPolling) return;
  deliveryPolling = true;
  try {
    const orders = await Order.find({
      'delivery.status': { $in: ['requested', 'pending', 'pickup', 'in_transit'] },
    }).limit(20);
    for (const order of orders) {
      try {
        const settings = await userSettings(String(order.userId));
        if (!isUberConfigured(settings) || !order.delivery?.externalId) continue;
        const before = {
          courierName: order.delivery?.courierName,
          courierVehicle: order.delivery?.courierVehicle,
          courierPlate: order.delivery?.courierPlate,
          trackingUrl: order.delivery?.trackingUrl,
        };
        const result = await getUberDelivery(settings, order.delivery.externalId);
        const change = applyUberDeliveryToOrder(order, result);
        const courierAssigned = !before.courierName && !!result.courierName;
        const noticeStatus =
          change.status === 'pending' && courierAssigned ? 'pickup' : change.status;
        const detailChanged =
          before.courierName !== result.courierName ||
          before.courierVehicle !== result.courierVehicle ||
          before.courierPlate !== result.courierPlate ||
          before.trackingUrl !== result.trackingUrl;
        if (!change.changed && !detailChanged) continue;
        await order.save();
        if (change.changed || courierAssigned)
          await notifyDeliveryStatus(
            String(order.userId),
            deliveryNotices(
              settings,
              noticeStatus,
              {
                externalId: order.delivery?.externalId,
                customerName: order.contactName,
                courierName: result.courierName,
                courierVehicle: result.courierVehicle,
                courierPlate: result.courierPlate,
                trackingUrl: result.trackingUrl,
              },
              order.chatId,
              '/#deliveries',
            ),
          );
        emit(String(order.userId), 'order.updated', order);
      } catch (error) {
        app?.log.warn(
          { status: (error as any)?.status, orderId: String(order._id) },
          'Delivery status polling failed',
        );
      }
    }
    const standalone = await StandaloneDelivery.find({
      status: { $in: ['requested', 'pending', 'pickup', 'in_transit'] },
    }).limit(20);
    for (const delivery of standalone) {
      try {
        const settings = await userSettings(String(delivery.userId));
        if (!isUberConfigured(settings)) continue;
        const result = await getUberDelivery(settings, delivery.externalId);
        const previousStatus = delivery.status;
        const courierAssigned = !delivery.courierName && !!result.courierName;
        const noticeStatus =
          previousStatus === result.status && courierAssigned ? 'pickup' : result.status;
        const detailChanged =
          delivery.courierName !== result.courierName ||
          delivery.courierVehicle !== result.courierVehicle ||
          delivery.courierPlate !== result.courierPlate ||
          delivery.trackingUrl !== result.trackingUrl;
        if (result.status === delivery.status && !detailChanged) continue;
        delivery.status = result.status;
        delivery.trackingUrl = result.trackingUrl;
        delivery.courierName = result.courierName;
        delivery.courierPhone = result.courierPhone;
        delivery.courierVehicle = result.courierVehicle;
        delivery.courierPlate = result.courierPlate;
        delivery.updatedAt = new Date().toISOString();
        if (result.status === 'delivered') delivery.deliveredAt = new Date().toISOString();
        await delivery.save();
        if ((previousStatus !== result.status || courierAssigned) && delivery.recipientPhone)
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
          );
        emit(String(delivery.userId), 'delivery.updated', { _id: delivery._id });
      } catch (error) {
        app?.log.warn(
          { status: (error as any)?.status, deliveryId: String(delivery._id) },
          'Standalone delivery polling failed',
        );
      }
    }
  } catch (error) {
    app?.log.warn({ err: error }, 'Delivery polling failed');
  } finally {
    deliveryPolling = false;
  }
}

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
  deliveryTimer = setInterval(() => void pollActiveDeliveries(), 60_000);
  deliveryTimer.unref();
}
export function stopJobs() {
  if (timer) clearInterval(timer);
  if (deliveryTimer) clearInterval(deliveryTimer);
  typing.stopAll();
}
