import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { config } from '../config.js';
import { nextSequence } from '../db/sequences.js';
import { decide, describeImage } from '../ai.js';
import {
  CustomerAddress,
  Order,
  Simulation,
  UserNotification,
  userSettings,
} from '../db/models.js';
import { emit } from './engine.js';
import {
  createNotification,
  sendNotificationToUser,
  teamNotificationEnabled,
} from './notifications.js';
import { withAutomaticFooter } from '../utils/automaticFooter.js';
import { isAttendantAvailable } from './attendantSchedule.js';
import {
  buildOrderSummary,
  canQuoteDelivery,
  formatDeliveryQuoteLine,
  hasDeliveryAddress,
  hasUberAddress,
  simulationOrderNotification,
  type ExistingOrder,
  type OrderAddress,
  type OrderContext,
  type OrderDraft,
} from './orders.js';
import { applyOrderTurn } from './orderFlow.js';
import { isUberConfigured, quoteUberDelivery } from '../delivery/uberDirect.js';

const messageInput = z.object({ text: z.string().trim().min(1).max(3000) });
const customerInput = z
  .object({
    text: z.string().trim().max(3000).default(''),
    imageDataUrl: z.string().max(14_000_000).optional(),
  })
  .refine((value) => !!(value.text || value.imageDataUrl), {
    message: 'Escreva uma mensagem ou selecione uma imagem.',
  });
async function imageDescription(dataUrl: string, caption: string) {
  const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) throw Object.assign(new Error('Formato de imagem inválido.'), { statusCode: 400 });
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > 5 * 1024 * 1024)
    throw Object.assign(new Error('A imagem deve ter até 5 MB.'), { statusCode: 400 });
  return describeImage(bytes, match[1], caption);
}
const questionText = (message: any) =>
  `${message.body}${message.imageDescription ? `\n[Descrição da imagem enviada pelo cliente, não verificada: ${message.imageDescription}]` : ''}`;
const snapshot = (simulation: any) => ({ items: simulation.messages, state: simulation.state });
const now = () => Math.floor(Date.now() / 1000);
const aiHistory = (messages: any[], limit: number) =>
  messages
    .slice(-limit)
    .map((m) => ({ id: m.id, body: questionText(m), fromMe: !m.fromMe, timestamp: m.timestamp }));
function orderContext(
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
function append(simulation: any, body: string, fromMe: boolean, action: string, reason = '') {
  if (body)
    simulation.messages.push({ id: randomUUID(), body, fromMe, timestamp: now(), action, reason });
  simulation.messages = simulation.messages.slice(-200);
}

async function completeAiReply(
  userId: string,
  settings: any,
  simulation: any,
  text: string,
  history: ReturnType<typeof aiHistory>,
) {
  const receivedAt = simulation.messages.at(-1)?.timestamp
    ? new Date(simulation.messages.at(-1).timestamp * 1000)
    : new Date();
  if (
    settings.attendantAvailable &&
    settings.attendantScheduleEnabled &&
    !isAttendantAvailable(settings, receivedAt, config.BUSINESS_TIME_ZONE)
  ) {
    simulation.state = 'WAITING_HUMAN';
    append(
      simulation,
      withAutomaticFooter(settings.unavailableMessage, settings.automaticReplyFooter),
      false,
      'handoff',
      'Fora do horário de atendimento',
    );
    await simulation.save();
    return {
      ...snapshot(simulation),
      decision: 'handoff',
      reason: 'Fora do horário de atendimento',
    };
  }
  const saved = await CustomerAddress.findOne({ userId, chatId: '__simulation__' }).lean();
  const latest = await Order.findOne({ userId, origin: 'simulation' })
    .sort({ createdAt: -1 })
    .select('status summary cancelReason createdAt')
    .lean();
  const existingOrder: ExistingOrder | null = latest
    ? {
        id: String(latest._id),
        status: latest.status as ExistingOrder['status'],
        summary: latest.summary,
        cancelReason: latest.cancelReason,
        createdAt: ((latest as any).createdAt as Date | undefined)?.toISOString(),
      }
    : null;
  const context = orderContext(
    settings,
    simulation.orderDraft,
    (saved?.address as OrderAddress | undefined) ?? null,
    existingOrder,
  );
  const decision = await decide(userId, text, history, simulation.clarificationCount, context);
  if (decision.action === 'order' && settings.ordersEnabled) {
    const existing = simulation.orderDraft
      ? ((simulation.orderDraft as unknown as { toObject?: () => OrderDraft }).toObject?.() ??
        simulation.orderDraft)
      : null;
    const lastReply = [...simulation.messages].reverse().find((message) => !message.fromMe)?.body;
    const turn = applyOrderTurn({
      draft: existing,
      decision: decision.order,
      message: decision.message,
      question: text,
      lastReply,
      deliveryEnabled: settings.orderDeliveryEnabled !== false,
      pickupEnabled: settings.orderPickupEnabled !== false,
      uberAddressRequired: !!context?.deliveryQuoteConfigured,
      savedAddress: context?.savedAddress ?? null,
      defaultCity: context?.defaultCity,
      defaultState: context?.defaultState,
      timeZone: config.BUSINESS_TIME_ZONE,
      receivedMessage: settings.orderReceivedMessage,
      receivedMessageEnabled: settings.orderReceivedNotifyEnabled !== false,
    });
    const draft = turn.draft;
    if (draft.fulfillment === 'DELIVERY' && hasDeliveryAddress(draft.address))
      await CustomerAddress.findOneAndUpdate(
        { userId, chatId: '__simulation__' },
        { $set: { address: draft.address } },
        { upsert: true },
      );
    let quoteLine = '';
    if (
      canQuoteDelivery({
        fulfillment: draft.fulfillment,
        deliveryEnabled: !!context?.deliveryEnabled,
        deliveryQuoteEnabled: context?.deliveryQuoteEnabled,
        deliveryQuoteConfigured: context?.deliveryQuoteConfigured,
        address: draft.address,
      })
    ) {
      const current = draft.deliveryQuote;
      const expired = !!current?.expiresAt && new Date(current.expiresAt).getTime() < Date.now();
      if (!current || expired) {
        try {
          const quote = await quoteUberDelivery(settings, settings.storeAddress, draft.address);
          draft.deliveryQuote = quote;
          quoteLine = formatDeliveryQuoteLine(quote);
        } catch {}
      }
    }
    const responseText = quoteLine ? `${turn.reply}\n\n${quoteLine}` : turn.reply;
    if (turn.action === 'cancel') {
      simulation.orderDraft = undefined;
      append(simulation, turn.reply, false, 'order', 'Pedido cancelado');
    } else if (turn.action === 'ask' || turn.action === 'summary') {
      simulation.orderDraft = draft;
      append(simulation, responseText, false, 'order', decision.reason);
    } else {
      const summary = buildOrderSummary(draft, { timeZone: config.BUSINESS_TIME_ZONE });
      const number = await nextSequence(userId, 'orderSequence');
      const order = await Order.findOneAndUpdate(
        { userId, draftId: draft.id },
        {
          $setOnInsert: {
            number,
            userId,
            chatId: '__simulation__',
            contactName: '',
            draftId: draft.id,
            origin: 'simulation',
            status: 'AWAITING_REVIEW',
            items: draft.items,
            fulfillment: draft.fulfillment as 'DELIVERY' | 'PICKUP',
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
      simulation.orderDraft = undefined;
      simulation.state = 'WAITING_HUMAN';
      append(
        simulation,
        responseText,
        false,
        'order',
        'Pedido de simulação aguardando confirmação',
      );
      if (order) {
        if (teamNotificationEnabled(settings, 'order')) {
          const push = simulationOrderNotification(order);
          const notification = await createNotification(userId, push, 'order');
          emit(userId, 'notification.created', notification);
          void sendNotificationToUser(userId, push).catch(() => {});
        }
        emit(userId, 'order.created', order);
      }
    }
    await simulation.save();
    return { ...snapshot(simulation), decision: 'order', reason: decision.reason };
  }
  if (
    decision.action === 'reply' ||
    decision.action === 'clarify' ||
    decision.action === 'date_reply' ||
    decision.action === 'time_reply'
  ) {
    if (!decision.message.trim())
      throw Object.assign(new Error('Resposta estruturada vazia da IA. Tente novamente.'), {
        statusCode: 502,
      });
    append(
      simulation,
      withAutomaticFooter(decision.message, settings.automaticReplyFooter),
      false,
      decision.action,
      decision.reason,
    );
    if (decision.action === 'clarify') simulation.clarificationCount++;
  } else if (decision.action === 'handoff') {
    simulation.state = 'WAITING_HUMAN';
    append(
      simulation,
      withAutomaticFooter(
        isAttendantAvailable(settings, new Date(), config.BUSINESS_TIME_ZONE)
          ? settings.handoffMessage
          : settings.unavailableMessage,
        settings.automaticReplyFooter,
      ),
      false,
      'handoff',
      decision.reason,
    );
  } else {
    const last = simulation.messages.at(-1);
    if (last) last.action = 'no_reply';
  }
  await simulation.save();
  return { ...snapshot(simulation), decision: decision.action, reason: decision.reason };
}
export function registerSimulation(app: FastifyInstance) {
  async function enabled(userId: string) {
    const settings = await userSettings(userId);
    if (!settings.simulationEnabled)
      throw Object.assign(new Error('Habilite a conversa de simulação nas configurações.'), {
        statusCode: 403,
      });
    return settings;
  }
  app.get('/api/simulation', async (req) => {
    const userId = String((req as any).userId);
    await enabled(userId);
    const simulation = await Simulation.findOneAndUpdate(
      { userId },
      { $setOnInsert: { userId } },
      { upsert: true, new: true },
    );
    return snapshot(simulation);
  });
  app.delete('/api/simulation', async (req) => {
    const userId = String((req as any).userId);
    await enabled(userId);
    await Promise.all([
      Simulation.updateOne(
        { userId },
        {
          $set: { messages: [], clarificationCount: 0, state: 'AI' },
          $unset: { orderDraft: 1 },
        },
      ),
      Order.deleteMany({ userId, origin: 'simulation' }),
      CustomerAddress.deleteOne({ userId, chatId: '__simulation__' }),
      UserNotification.deleteMany({ userId, chatId: '__simulation__' }),
    ]);
    return { items: [], state: 'AI' };
  });
  app.post('/api/simulation/assume', async (req, reply) => {
    const userId = String((req as any).userId),
      settings = await enabled(userId);
    const simulation = await Simulation.findOne({ userId });
    if (!simulation || simulation.state !== 'WAITING_HUMAN') {
      reply.code(409);
      return { error: 'A simulação não está aguardando atendente.' };
    }
    simulation.state = 'HUMAN';
    append(simulation, settings.assumeMessage, false, 'assume');
    await simulation.save();
    return snapshot(simulation);
  });
  app.post('/api/simulation/close', async (req, reply) => {
    const userId = String((req as any).userId),
      settings = await enabled(userId);
    const simulation = await Simulation.findOne({ userId });
    if (!simulation || simulation.state === 'AI') {
      reply.code(409);
      return { error: 'A simulação não está em atendimento humano.' };
    }
    simulation.state = 'AI';
    simulation.clarificationCount = 0;
    simulation.orderDraft = undefined;
    append(simulation, settings.closeMessage, false, 'close');
    await simulation.save();
    return snapshot(simulation);
  });
  app.post('/api/simulation/attendant', async (req, reply) => {
    const userId = String((req as any).userId);
    await enabled(userId);
    const { text } = messageInput.parse(req.body);
    const simulation = await Simulation.findOne({ userId });
    if (!simulation || simulation.state !== 'HUMAN') {
      reply.code(409);
      return { error: 'Assuma a simulação antes de responder como atendente.' };
    }
    append(simulation, text, false, 'attendant');
    await simulation.save();
    return snapshot(simulation);
  });
  app.post(
    '/api/simulation/retry',
    { config: { rateLimit: { max: 12, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const userId = String((req as any).userId),
        settings = await enabled(userId);
      const simulation = await Simulation.findOne({ userId });
      const last = simulation?.messages.at(-1);
      if (!simulation || simulation.state !== 'AI' || last?.action !== 'customer') {
        reply.code(409);
        return { error: 'Não há mensagem pendente de resposta na simulação.' };
      }
      if (!config.OPENROUTER_API_KEY || !config.OPENROUTER_TEXT_MODEL) {
        reply.code(409);
        return { error: 'Configure OpenRouter no servidor para testar a IA.' };
      }
      return completeAiReply(
        userId,
        settings,
        simulation,
        questionText(last),
        aiHistory(simulation.messages.slice(0, -1), settings.historyLimit),
      );
    },
  );
  app.post(
    '/api/simulation',
    { bodyLimit: 14_000_000, config: { rateLimit: { max: 12, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const userId = String((req as any).userId),
        settings = await enabled(userId);
      const { text, imageDataUrl } = customerInput.parse(req.body);
      const simulation = await Simulation.findOneAndUpdate(
        { userId },
        { $setOnInsert: { userId } },
        { upsert: true, new: true },
      );
      if (simulation.state === 'WAITING_HUMAN') {
        reply.code(409);
        return { error: 'Assuma a simulação para continuar.' };
      }
      if (
        simulation.state === 'AI' &&
        (!config.OPENROUTER_API_KEY || !config.OPENROUTER_TEXT_MODEL)
      ) {
        reply.code(409);
        return { error: 'Configure OpenRouter no servidor para testar a IA.' };
      }
      if (simulation.state === 'HUMAN') {
        if (imageDataUrl) {
          reply.code(409);
          return { error: 'Envie imagens de teste enquanto a IA está ativa.' };
        }
        append(simulation, text, true, 'customer');
        await simulation.save();
        return { ...snapshot(simulation), decision: 'human_wait' };
      }
      if (imageDataUrl && !config.OPENROUTER_IMAGE_MODEL) {
        reply.code(409);
        return { error: 'Configure OPENROUTER_IMAGE_MODEL no servidor.' };
      }
      const history = aiHistory(simulation.messages, settings.historyLimit);
      const description = imageDataUrl ? await imageDescription(imageDataUrl, text) : '';
      append(
        simulation,
        imageDataUrl ? `[Imagem]${text ? ` ${text}` : ''}` : text,
        true,
        'customer',
      );
      if (description)
        simulation.messages[simulation.messages.length - 1]!.imageDescription = description;
      await simulation.save();
      return completeAiReply(
        userId,
        settings,
        simulation,
        questionText(simulation.messages[simulation.messages.length - 1]!),
        history,
      );
    },
  );
}
