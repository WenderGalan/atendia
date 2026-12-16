import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  Conversation,
  CustomerAddress,
  Order,
  userSession,
  userSettings,
} from '../../db/models.js';
import { privateChat, waha } from '../../integrations/waha.js';
import { suggest } from '../../ai.js';
import { close, emit, enqueue, send, takeover } from '../../services/engine.js';
import { missingStateChats, type ConversationStateRow } from '../../services/conversations.js';
import {
  loadConversationMediaCache,
  resolveMessageContent,
} from '../../services/messageContent.js';
import { clearAttendantWait } from '../../services/waitingAlerts.js';
import { id, params } from '../context.js';
import { bodyText } from '../schemas/conversations.schema.js';

export async function listConversations(req: FastifyRequest) {
  const query = z
    .object({
      search: z.string().max(100).optional(),
      state: z.enum(['AI', 'WAITING_HUMAN', 'HUMAN']).optional(),
      cursor: z.coerce.number().int().min(0).default(0),
    })
    .parse(req.query);
  const s = await userSession(id(req));
  let live: any;
  try {
    live = await waha.getSession(s.wahaSessionName);
  } catch {
    return { items: [], nextCursor: null };
  }
  if (live.status !== 'WORKING') return { items: [], nextCursor: null };
  const chats = await waha.chats(s.wahaSessionName, 100, query.cursor);
  const searchTerm = (query.search || '').trim();
  const valid = chats
    .filter((c: any) => privateChat(c.id || c.chatId))
    .filter(
      (c: any) =>
        !searchTerm ||
        JSON.stringify([c.id, c.chatId, c.name, c.pushname])
          .toLowerCase()
          .includes(searchTerm.toLowerCase()),
    );
  const ids = valid.map((c: any) => c.id || c.chatId);
  // O overview do WAHA não lista todos os chats. Atendimentos pendentes ou já
  // assumidos salvos no Mongo precisam continuar visíveis na inbox, mesmo que
  // o chat não apareça nessa listagem (ex.: conversa antiga identificada por LID).
  const searchRegex = searchTerm
    ? new RegExp(searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
    : null;
  const pendingStates =
    query.cursor === 0 && query.state !== 'AI'
      ? ((await Conversation.find({
          userId: id(req),
          state: query.state ? query.state : { $in: ['WAITING_HUMAN', 'HUMAN'] },
          ...(searchRegex ? { $or: [{ chatId: searchRegex }, { contactName: searchRegex }] } : {}),
        })
          .sort({ updatedAt: -1 })
          .limit(100)
          .select('chatId state contactName handoffReason assignedTo updatedAt')
          .lean()) as unknown as ConversationStateRow[])
      : [];
  const stateChatIds = [...new Set([...ids, ...pendingStates.map((state) => state.chatId)])];
  const states = stateChatIds.length
    ? await Conversation.find({ userId: id(req), chatId: { $in: stateChatIds } }).lean()
    : [];
  const map = new Map(states.map((c) => [c.chatId, c]));
  const orders = stateChatIds.length
    ? await Order.find({
        userId: id(req),
        chatId: { $in: stateChatIds },
        status: { $in: ['AWAITING_REVIEW', 'CONFIRMED'] },
      })
        .sort({ createdAt: -1 })
        .select('number chatId status summary createdAt')
        .lean()
    : [];
  const orderMap = new Map<string, (typeof orders)[number]>();
  for (const order of orders) if (!orderMap.has(order.chatId)) orderMap.set(order.chatId, order);
  const missing = missingStateChats(pendingStates, ids, orderMap);
  const items = [
    ...missing,
    ...valid.map((c: any) => {
      const chatId = c.id || c.chatId;
      return {
        ...c,
        chatId,
        conversation: {
          ...(map.get(chatId) || { state: 'AI' }),
          order: orderMap.get(chatId) || null,
        },
      };
    }),
  ].filter((c: any) => !query.state || c.conversation.state === query.state);
  return {
    items,
    nextCursor: chats.length === 100 ? query.cursor + 100 : null,
  };
}

export async function listMessages(req: FastifyRequest) {
  const chatId = params(req);
  if (!privateChat(chatId)) throw new Error('Chat inválido');
  const query = z.object({ cursor: z.coerce.number().int().min(0).default(0) }).parse(req.query);
  const s = await userSession(id(req));
  const messages = await waha.messages(s.wahaSessionName, chatId, 30, query.cursor);
  return { items: messages, nextCursor: messages.length === 30 ? query.cursor + 30 : null };
}

export async function sendMessage(req: FastifyRequest) {
  const chatId = params(req);
  if (!privateChat(chatId)) throw new Error('Chat inválido');
  const { text } = bodyText.parse(req.body);
  const s = await userSession(id(req));
  const settings = await userSettings(id(req));
  let c = await Conversation.findOne({ userId: id(req), chatId });
  if (!c) c = await Conversation.create({ userId: id(req), chatId });
  if (c.state === 'AI' && settings.manualPhoneBehavior === 'AUTO_TAKEOVER')
    await takeover(id(req), chatId, 'account', false);
  else if (c.state === 'AI' && settings.manualPhoneBehavior === 'TEMP_PAUSE')
    await Conversation.updateOne(
      { _id: c._id },
      {
        $set: {
          temporaryPauseUntil: new Date(Date.now() + settings.temporaryPauseMinutes * 60000),
        },
        $inc: { conversationVersion: 1 },
      },
    );
  const message = await send(id(req), chatId, text);
  await clearAttendantWait(id(req), chatId, new Date());
  const current = await Conversation.findOne({ userId: id(req), chatId });
  if (current?.state === 'HUMAN' && settings.automationEnabled) {
    const due = new Date(Date.now() + settings.inactivityHours * 3600000);
    const updated = await Conversation.findOneAndUpdate(
      { _id: current._id },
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
    if (updated)
      await enqueue(
        id(req),
        String(updated._id),
        'inactivity_warning',
        updated.conversationVersion,
        due,
      );
  }
  emit(id(req), 'conversation.new-message', { chatId });
  return { message };
}

export async function takeoverConversation(req: FastifyRequest) {
  const { notify } = z.object({ notify: z.boolean().default(true) }).parse(req.body ?? {});
  return takeover(id(req), params(req), 'account', notify);
}

export async function closeConversation(req: FastifyRequest) {
  const { notify } = z.object({ notify: z.boolean().default(true) }).parse(req.body ?? {});
  return close(id(req), params(req), 'manual', notify);
}

async function incomingMessage(req: FastifyRequest, chatId: string, messageId: string) {
  const s = await userSession(id(req));
  const history = await waha.messages(s.wahaSessionName, chatId, 30);
  const message = history.find((x) => x.id === messageId && !x.fromMe);
  if (!message) throw new Error('Mensagem não encontrada');
  return { history, message };
}

export async function messageContent(req: FastifyRequest) {
  const chatId = params(req);
  if (!privateChat(chatId)) throw new Error('Chat inválido');
  const { messageId } = z.object({ messageId: z.string().min(1) }).parse(req.body);
  const { message } = await incomingMessage(req, chatId, messageId);
  const content = await resolveMessageContent(id(req), chatId, message);
  return { kind: content.kind, text: content.text.slice(0, 4000) };
}

export async function suggestReply(req: FastifyRequest) {
  const chatId = params(req);
  if (!privateChat(chatId)) throw new Error('Chat inválido');
  const { messageId } = z.object({ messageId: z.string().min(1) }).parse(req.body);
  const { history, message: m } = await incomingMessage(req, chatId, messageId);
  const mediaCache = await loadConversationMediaCache(id(req), chatId);
  const target = await resolveMessageContent(id(req), chatId, m, { cache: mediaCache });
  const contextualHistory = await Promise.all(
    history.map(async (item) => {
      if (item.id === m.id) return { ...item, body: target.promptText };
      const content = await resolveMessageContent(id(req), chatId, item, {
        cache: mediaCache,
        cachedOnly: true,
      });
      return content.promptText ? { ...item, body: content.promptText } : item;
    }),
  );
  const settings = await userSettings(id(req));
  const conversation = await Conversation.findOne({ userId: id(req), chatId });
  const saved = await CustomerAddress.findOne({ userId: id(req), chatId }).lean();
  const latestOrder = settings.ordersEnabled
    ? await Order.findOne({ userId: id(req), chatId })
        .sort({ createdAt: -1 })
        .lean()
    : null;
  const draft = conversation?.orderDraft
    ? ((conversation.orderDraft as any).toObject?.() ?? conversation.orderDraft)
    : null;
  const orderContext =
    settings.ordersEnabled && (settings.orderDeliveryEnabled || settings.orderPickupEnabled)
      ? {
          enabled: true,
          deliveryEnabled: settings.orderDeliveryEnabled !== false,
          pickupEnabled: settings.orderPickupEnabled !== false,
          draft,
          savedAddress: saved?.address ?? null,
          defaultCity: String(settings.storeAddress?.city || '').trim(),
          existingOrder: latestOrder
            ? {
                id: String(latestOrder._id),
                status: latestOrder.status as any,
                summary: latestOrder.summary,
                cancelReason: latestOrder.cancelReason,
                createdAt: ((latestOrder as any).createdAt as Date | undefined)?.toISOString(),
              }
            : null,
        }
      : undefined;
  return { text: await suggest(id(req), target.promptText, contextualHistory, orderContext) };
}
