import { KnowledgeTopic, KnowledgeCategory, Settings } from '../db/models.js';
import { config } from '../config.js';
import { asksCurrentDate, dateOnlyReply, formatBusinessDate } from '../utils/businessDate.js';
import {
  asksCurrentTime,
  asksOpenNow,
  currentTimeReply,
  formatBusinessTime,
  isBusinessHoursTopic,
  verifiedHoursReply,
  hasBusinessHoursEvidence,
  parseCustomerHours,
} from '../utils/businessTime.js';
import type { WahaMessage } from '../integrations/waha.js';
import { validKnowledgeSources } from '../services/rules.js';
import { additionalInstructionsSource } from '../services/additionalInstructionsTopic.js';
import {
  looksLikeOrderIntent,
  looksLikeOrderStatus,
  missingOrderFields,
  orderDecisionSchema,
  uberAddressFields,
  type OrderAddress,
  type OrderContext,
  type OrderDecision,
  type OrderDraft,
} from '../services/orders.js';
import { chatCompletion } from './client.js';
import {
  decisionSystemPrompt,
  decisionUserPrompt,
  orderExtractionSystemPrompt,
  orderExtractionUserPrompt,
  orderRules,
  PROMPT_LIMITS,
  prepareHistoryForPrompt,
  prepareQuestionForPrompt,
  prepareTopicsForPrompt,
} from './prompts.js';
import { actionSchema } from './schemas.js';

export function parseDecisionContent(content: string): AiDecision {
  const trimmed = content.trim();
  const json = trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    const parsed = actionSchema.parse(JSON.parse(json));
    if (parsed.action !== 'order') {
      const { order: _order, ...decision } = parsed;
      return decision as AiDecision;
    }
    return parsed;
  } catch {
    throw Object.assign(new Error('Resposta estruturada inválida da IA. Tente novamente.'), {
      statusCode: 502,
    });
  }
}

type DecisionBase = {
  message: string;
  knowledgeIds: string[];
  reason: string;
};

export type AiDecision =
  | (DecisionBase & {
      action: 'reply' | 'handoff' | 'clarify' | 'no_reply' | 'date_reply';
    })
  | (DecisionBase & { action: 'order'; order: OrderDecision })
  | (DecisionBase & { action: 'time_reply' });

const normalize = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export async function relevantTopics(userId: string, question: string) {
  const terms = new Set(
    normalize(question)
      .split(/\W+/)
      .filter((x) => x.length > 2),
  );
  const [topics, inactiveCategories] = await Promise.all([
    KnowledgeTopic.find({ userId, enabled: true }).lean(),
    KnowledgeCategory.find({ userId, enabled: false }).select('name').lean(),
  ]);
  const inactive = new Set(inactiveCategories.map((category) => category.name));
  return topics
    .filter(
      (topic) => !topic.categories.length || topic.categories.some((name) => !inactive.has(name)),
    )
    .map((t) => ({
      topic: t,
      score:
        [t.title, ...t.alternativeQuestions, ...t.keywords, ...t.categories, t.answer].reduce(
          (n, s) =>
            n +
            normalize(s)
              .split(/\W+/)
              .filter((x) => terms.has(x)).length,
          0,
        ) + (asksOpenNow(question) && isBusinessHoursTopic(t) ? 10 : 0),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((x) => x.topic);
}

async function extractOrder(
  question: string,
  history: WahaMessage[],
  draft: OrderDraft | null,
  savedAddress: OrderAddress | null,
  modes: { deliveryEnabled: boolean; pickupEnabled: boolean },
): Promise<OrderDecision> {
  const draftData = draft
    ? {
        items: draft.items,
        fulfillment: draft.fulfillment,
        address: draft.address,
        scheduleText: draft.scheduleText,
        scheduledFor: draft.scheduledFor,
        notes: draft.notes,
      }
    : null;
  const historyData = prepareHistoryForPrompt(history, {
    maxMessages: PROMPT_LIMITS.orderHistoryMaxMessages,
  });
  const now = new Date();
  const currentDate = formatBusinessDate(now, config.BUSINESS_TIME_ZONE);
  const currentTime = formatBusinessTime(now, config.BUSINESS_TIME_ZONE);
  const raw = await chatCompletion({
    task: 'orderExtraction',
    messages: [
      {
        role: 'system',
        content: orderExtractionSystemPrompt({
          timeZone: config.BUSINESS_TIME_ZONE,
          currentDate,
          currentTime,
          deliveryEnabled: modes.deliveryEnabled,
          pickupEnabled: modes.pickupEnabled,
        }),
      },
      {
        role: 'user',
        content: orderExtractionUserPrompt({
          draftData,
          savedAddress,
          question: prepareQuestionForPrompt(question),
          historyData,
        }),
      },
    ],
  });
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  return orderDecisionSchema.parse(JSON.parse(cleaned));
}

export async function decide(
  userId: string,
  question: string,
  history: WahaMessage[],
  clarificationCount: number,
  orderContext?: OrderContext,
): Promise<AiDecision> {
  const settings = await Settings.findOne({ userId });
  if (!settings) throw new Error('Settings unavailable');
  const now = new Date();
  const currentDate = formatBusinessDate(now, config.BUSINESS_TIME_ZONE);
  const currentTime = formatBusinessTime(now, config.BUSINESS_TIME_ZONE);
  const topics = await relevantTopics(userId, question);
  const hoursTopics = topics.filter(
    (topic) => isBusinessHoursTopic(topic) && hasBusinessHoursEvidence(topic.answer),
  );
  const hasHoursTopic = hoursTopics.length > 0;
  if (asksOpenNow(question) && hoursTopics.length === 1) {
    const verified = verifiedHoursReply(
      question,
      hoursTopics[0].answer,
      now,
      config.BUSINESS_TIME_ZONE,
    );
    if (verified)
      return {
        action: 'reply',
        message: verified,
        knowledgeIds: [String(hoursTopics[0]._id)],
        reason: '',
      };
  }
  if (
    (asksCurrentTime(question) && !asksOpenNow(question)) ||
    (asksOpenNow(question) && !hasHoursTopic)
  ) {
    const previousHours =
      asksOpenNow(question) && !parseCustomerHours(question)
        ? [...history]
            .reverse()
            .find(
              (message) =>
                !message.fromMe &&
                message.body &&
                message.timestamp &&
                formatBusinessDate(
                  new Date(message.timestamp * 1000),
                  config.BUSINESS_TIME_ZONE,
                ) === currentDate &&
                parseCustomerHours(message.body),
            )?.body
        : undefined;
    return {
      action: 'time_reply',
      message: currentTimeReply(
        question,
        now,
        config.BUSINESS_TIME_ZONE,
        previousHours || question,
      ),
      knowledgeIds: [],
      reason: '',
    };
  }
  if (asksCurrentDate(question) && !topics.length)
    return {
      action: 'date_reply',
      message: dateOnlyReply(question, currentDate),
      knowledgeIds: [],
      reason: '',
    };
  const ids = new Set(topics.map((t) => String(t._id)));
  const orderDraft = orderContext?.enabled ? orderContext.draft : null;
  const missingOrder =
    orderDraft && orderContext
      ? missingOrderFields(
          orderDraft,
          orderContext.deliveryEnabled,
          orderContext.pickupEnabled,
        ).filter((field) => !(field === 'address.city' && orderContext.defaultCity))
      : [];
  const uberMissing =
    orderDraft &&
    orderContext?.deliveryEnabled &&
    orderContext.deliveryQuoteConfigured &&
    orderDraft.fulfillment === 'DELIVERY'
      ? uberAddressFields(orderDraft).filter((field) => field !== 'address.state')
      : [];
  const orderIntent =
    !!orderContext?.enabled && !looksLikeOrderStatus(question) && looksLikeOrderIntent(question);
  const humanRequested = /atendente|humano|falar com algu[eé]m|falar com uma pessoa/i.test(
    normalize(question),
  );
  const activeOrder = !!orderContext?.enabled && (!!orderDraft || orderIntent);
  const extractedPromise =
    activeOrder && !humanRequested
      ? extractOrder(question, history, orderDraft, orderContext?.savedAddress ?? null, {
          deliveryEnabled: orderContext?.deliveryEnabled !== false,
          pickupEnabled: orderContext?.pickupEnabled !== false,
        }).catch(() => null)
      : null;
  const hasAdditionalInstructionsTopic = topics.some(
    (topic) => topic.source === additionalInstructionsSource,
  );
  const content = await chatCompletion({
    task: 'decision',
    temperature: settings.temperature,
    reasoningEffort: settings.reasoningEffort,
    maxCompletionTokens: orderContext?.enabled ? 1600 : 1024,
    messages: [
      {
        role: 'system',
        content: decisionSystemPrompt({
          timeZone: config.BUSINESS_TIME_ZONE,
          currentDate,
          currentTime,
          additionalInstructions: hasAdditionalInstructionsTopic
            ? ''
            : String(settings.additionalInstructions || ''),
          orderSection: orderContext?.enabled
            ? orderRules(orderContext, config.BUSINESS_TIME_ZONE)
            : '',
          topics: prepareTopicsForPrompt(topics),
        }),
      },
      {
        role: 'user',
        content: decisionUserPrompt({
          history: prepareHistoryForPrompt(history, { includeId: true }),
          question: prepareQuestionForPrompt(question),
          clarificationCount,
          orderDraft,
          orderContext,
          missingOrder,
          uberMissing,
        }),
      },
    ],
  });
  const parsed = parseDecisionContent(content);
  if (parsed.action === 'order' && !orderContext?.enabled)
    return {
      action: 'handoff',
      message: '',
      knowledgeIds: [],
      reason: 'Pedidos desabilitados',
    };
  if (activeOrder && !humanRequested) {
    const fallback = parsed.action === 'order' ? parsed.order : orderDecisionSchema.parse({});
    const extracted = (await extractedPromise) ?? fallback;
    return {
      action: 'order',
      message: parsed.action === 'handoff' ? '' : parsed.message,
      knowledgeIds: [],
      reason: parsed.reason,
      order: extracted,
    };
  }
  if (parsed.action === 'date_reply') {
    if (!asksCurrentDate(question))
      return {
        action: 'handoff',
        message: '',
        knowledgeIds: [],
        reason: 'Pergunta não é sobre a data atual',
      };
    return {
      action: 'date_reply',
      message: dateOnlyReply(question, currentDate),
      knowledgeIds: [],
      reason: '',
    };
  }
  const normalizedQuestion = question
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const existingOrderReply =
    parsed.action === 'reply' &&
    !!orderContext?.existingOrder &&
    (looksLikeOrderStatus(question) ||
      /\b(meu|minha)\s+(pedido|encomenda)\b/.test(normalizedQuestion));
  if (!validKnowledgeSources(parsed.action, parsed.knowledgeIds, ids) && !existingOrderReply)
    return { action: 'handoff', message: '', knowledgeIds: [], reason: 'Sem fonte válida na base' };
  if (
    parsed.action === 'reply' &&
    question.includes('[Descrição da imagem') &&
    /preço|valor|promoç|promoc|desconto|oferta|r\$/i.test(question)
  ) {
    const cited = topics.filter((t) => parsed.knowledgeIds.includes(String(t._id)));
    if (
      !cited.some((t) =>
        /preço|valor|promoç|promoc|desconto|oferta|r\$|\d+[,.]\d{2}/i.test(t.answer),
      )
    )
      return {
        action: 'handoff',
        message: '',
        knowledgeIds: [],
        reason: 'Preço ou promoção sem confirmação na base',
      };
  }
  if (
    parsed.action === 'clarify' &&
    (clarificationCount > 0 || settings.noAnswerAction === 'HANDOFF')
  )
    return {
      action: 'handoff',
      message: '',
      knowledgeIds: [],
      reason: 'Esclarecimento já tentado',
    };
  return parsed;
}

export async function suggest(
  userId: string,
  question: string,
  history: WahaMessage[],
  orderContext?: OrderContext,
) {
  const decision = await decide(userId, question, history, 0, orderContext);
  return decision.action === 'reply' ||
    decision.action === 'clarify' ||
    decision.action === 'date_reply' ||
    decision.action === 'time_reply' ||
    decision.action === 'order'
    ? decision.message
    : '';
}
