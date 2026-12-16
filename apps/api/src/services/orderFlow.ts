import { randomUUID } from 'node:crypto';
import {
  applyDefaultCity,
  applyDefaultState,
  buildOrderSummary,
  customerScheduleFromMessage,
  emptyOrderAddress,
  isOrderComplete,
  looksLikeAffirmative,
  looksLikeConfirmation,
  messageMentionsSchedule,
  mergeOrderDraft,
  missingOrderFields,
  normalizeFulfillment,
  orderFollowUpMessage,
  orderReceivedMessage,
  parseFulfillmentAnswer,
  seedSavedAddress,
  uberAddressFields,
  type OrderAddress,
  type OrderDecision,
  type OrderDraft,
  type OrderFulfillment,
} from './orders.js';

export type OrderTurnAction = 'ask' | 'summary' | 'confirm' | 'cancel';

export type OrderTurnInput = {
  draft: OrderDraft | null;
  decision: OrderDecision;
  message?: string;
  question: string;
  lastReply?: string;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  uberAddressRequired?: boolean;
  savedAddress?: OrderAddress | null;
  defaultCity?: string;
  defaultState?: string;
  timeZone?: string;
  receivedMessage: string;
  receivedMessageEnabled?: boolean;
};

export type OrderTurnResult = {
  draft: OrderDraft;
  missing: string[];
  recommended: string[];
  complete: boolean;
  action: OrderTurnAction;
  reply: string;
};

const normalize = (value: string) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export function askedOrderFields(message: string): string[] {
  const text = normalize(message);
  const fields = new Set<string>();
  if (
    /(prefere|preferem).*(entrega|retirada)|entrega ou retirada|retirada na loja|entrega em casa/.test(
      text,
    )
  )
    fields.add('fulfillment');
  if (
    /(quais|qual).*(itens|produtos)|o que (voce )?(gostaria|deseja|quer)|me (diga|informe) (os )?itens/.test(
      text,
    )
  )
    fields.add('items');
  if (/(qual (o )?(seu )?endereco|informe (o )?endereco|qual (a )?rua|informe (a )?rua)/.test(text))
    fields.add('address.street');
  if (/(qual|informe).*(numero)/.test(text)) fields.add('address.number');
  if (/(qual|informe).*(cidade)/.test(text)) fields.add('address.city');
  if (/(qual|informe|confirme|confirmar).*(bairro)/.test(text)) fields.add('address.neighborhood');
  if (/(qual|informe|confirme|confirmar).*(cep)/.test(text)) fields.add('address.postalCode');
  if (/(qual|informe|confirme|confirmar).*(uf|estado)/.test(text)) fields.add('address.state');
  if (/(qual|informe).*(complemento)/.test(text)) fields.add('address.complement');
  if (/(qual|informe).*(referencia)|ponto de referencia/.test(text))
    fields.add('address.reference');
  if (
    /para quando|que (dia|horario)|quando (voce )?(quer|prefere|gostaria)|qual (o )?(dia|horario)/.test(
      text,
    )
  )
    fields.add('schedule');
  return [...fields];
}

const UF_NAMES: Record<string, string> = {
  AC: 'acre',
  AL: 'alagoas',
  AP: 'amapa',
  AM: 'amazonas',
  BA: 'bahia',
  CE: 'ceara',
  DF: 'distrito federal',
  ES: 'espirito santo',
  GO: 'goias',
  MA: 'maranhao',
  MT: 'mato grosso',
  MS: 'mato grosso do sul',
  MG: 'minas gerais',
  PA: 'para',
  PB: 'paraiba',
  PR: 'parana',
  PE: 'pernambuco',
  PI: 'piaui',
  RJ: 'rio de janeiro',
  RN: 'rio grande do norte',
  RS: 'rio grande do sul',
  RO: 'rondonia',
  RR: 'roraima',
  SC: 'santa catarina',
  SP: 'sao paulo',
  SE: 'sergipe',
  TO: 'tocantins',
};

function questionMentionsState(question: string, state: string) {
  const text = normalize(question);
  const code = state.toLowerCase();
  const name = UF_NAMES[state.toUpperCase()];
  return new RegExp(`\\b${code}\\b`).test(text) || (!!name && text.includes(name));
}

function sameText(first: string, second: string) {
  return (
    normalize(first).replace(/\s+/g, ' ').trim() === normalize(second).replace(/\s+/g, ' ').trim()
  );
}

function asksOnlyAllowed(message: string, allowed: string[]) {
  const asked = askedOrderFields(message);
  return !asked.some((field) => !allowed.includes(field));
}

function looksInformational(message: string) {
  return message.includes('?') || message.split(/\s+/).filter(Boolean).length >= 3;
}

function looksLikePrematureSummary(message: string) {
  const text = normalize(message);
  return /resumo do pedido|resumo:|confirme se .*correto|confirme o pedido|posso registrar|confirme os dados/.test(
    text,
  );
}

export function applyOrderTurn(input: OrderTurnInput): OrderTurnResult {
  const { draft: current, deliveryEnabled, pickupEnabled } = input;
  const previousStage = current?.stage ?? 'collecting';
  const lastAsked = input.lastReply ? askedOrderFields(input.lastReply) : [];

  let decision = input.decision;
  const pendingFulfillment = current
    ? missingOrderFields(current, deliveryEnabled, pickupEnabled).includes('fulfillment')
    : true;
  if (decision.fulfillment === 'UNKNOWN' && pendingFulfillment) {
    const words = normalize(input.question).split(/\s+/).filter(Boolean).length;
    if (!input.question.includes('?') && (lastAsked.includes('fulfillment') || words <= 6)) {
      // Quando só uma modalidade está habilitada, um "sim" confirma a pergunta
      // "posso seguir com a retirada/entrega?" feita pelo próprio atendimento.
      const onlyEnabled: OrderFulfillment | null =
        deliveryEnabled && !pickupEnabled
          ? 'DELIVERY'
          : pickupEnabled && !deliveryEnabled
            ? 'PICKUP'
            : null;
      const fulfillment =
        parseFulfillmentAnswer(input.question) ??
        (onlyEnabled && looksLikeAffirmative(input.question) ? onlyEnabled : null);
      if (fulfillment)
        decision = {
          ...decision,
          fulfillment,
          intent: decision.intent === 'none' ? 'collect' : decision.intent,
        };
    }
  }

  const wasComplete = !!current && isOrderComplete(current, deliveryEnabled, pickupEnabled);
  const simpleConfirmation =
    wasComplete &&
    previousStage === 'confirming' &&
    (looksLikeAffirmative(input.question) ||
      (looksLikeConfirmation(input.question) &&
        input.question.split(/\s+/).filter(Boolean).length <= 4));
  if (simpleConfirmation)
    decision = {
      ...decision,
      items: [],
      fulfillment: 'UNKNOWN',
      address: emptyOrderAddress(),
      scheduleText: '',
      notes: '',
    };
  const draft = mergeOrderDraft(current, decision, current?.id ?? randomUUID(), {
    timeZone: input.timeZone,
  });
  const messageSchedule = customerScheduleFromMessage(input.question);
  if (messageSchedule) {
    // A mensagem atual manda no agendamento, mesmo que a extração tenha
    // repetido o horário antigo do rascunho ou do histórico.
    draft.scheduleText = messageSchedule;
    draft.scheduledFor = undefined;
  } else if (!current && decision.scheduleText.trim() && !messageMentionsSchedule(input.question)) {
    // Pedido novo nunca herda o horário de um pedido anterior que ficou no
    // histórico da conversa.
    draft.scheduleText = '';
    draft.scheduledFor = undefined;
  }
  draft.updatedAt = new Date();
  seedSavedAddress(draft, input.savedAddress ?? null, decision);
  applyDefaultCity(draft, input.defaultCity);
  applyDefaultState(draft, input.defaultState);
  const defaultState = String(input.defaultState || 'MS')
    .trim()
    .toUpperCase();
  const mentionsState = questionMentionsState(input.question, defaultState);
  if (draft.fulfillment === 'DELIVERY' && draft.address.state.toUpperCase() === defaultState) {
    if (mentionsState) draft.stateAssumed = false;
    else if (!current?.address.state.trim() || current.stateAssumed !== false)
      draft.stateAssumed = true;
  }
  const fulfillment = normalizeFulfillment(draft, deliveryEnabled, pickupEnabled);
  if (fulfillment !== draft.fulfillment) draft.fulfillment = fulfillment;
  // Sem entrega habilitada não há frete a exibir, mesmo que o rascunho tenha
  // guardado uma cotação de quando a entrega ainda estava ativa.
  if (!deliveryEnabled) draft.deliveryQuote = undefined;

  const missing = missingOrderFields(draft, deliveryEnabled, pickupEnabled);
  const complete = missing.length === 0;
  const recommended =
    complete && input.uberAddressRequired && draft.fulfillment === 'DELIVERY'
      ? uberAddressFields(draft)
      : [];
  const acknowledged =
    looksLikeConfirmation(input.question) || looksLikeAffirmative(input.question);
  const baseline = current
    ? {
        ...current,
        items: current.items.map((item) => ({ ...item })),
        address: { ...current.address },
      }
    : null;
  if (baseline) {
    applyDefaultCity(baseline, input.defaultCity);
    applyDefaultState(baseline, input.defaultState);
  }
  const summaryOptions = { timeZone: input.timeZone };
  const draftChanged =
    !!baseline &&
    buildOrderSummary(baseline, summaryOptions) !== buildOrderSummary(draft, summaryOptions);
  const canConfirm = complete && previousStage === 'confirming' && acknowledged && !draftChanged;

  let intent = decision.intent;
  if (intent === 'cancel') {
    draft.stage = previousStage;
    return {
      draft,
      missing,
      recommended,
      complete,
      action: 'cancel',
      reply:
        (input.message ?? '').trim() || 'Tudo bem, cancelei o pedido. Se precisar, é só chamar.',
    };
  }
  if (intent === 'confirm' && !canConfirm) intent = 'collect';
  else if (intent !== 'confirm' && canConfirm) intent = 'confirm';

  if (complete && intent === 'confirm' && canConfirm) {
    draft.stage = 'confirming';
    return {
      draft,
      missing,
      recommended,
      complete,
      action: 'confirm',
      reply:
        input.receivedMessageEnabled === false
          ? ''
          : orderReceivedMessage(input.receivedMessage, buildOrderSummary(draft, summaryOptions)),
    };
  }

  if (!complete) {
    draft.stage = 'collecting';
    const candidate = (input.message ?? '').trim();
    const askedCandidate = askedOrderFields(candidate);
    const candidateIsUseful = askedCandidate.length
      ? askedCandidate.includes(missing[0]!) && asksOnlyAllowed(candidate, missing)
      : looksInformational(candidate) && !looksLikePrematureSummary(candidate);
    let reply = candidateIsUseful
      ? candidate
      : orderFollowUpMessage(missing[0]!, deliveryEnabled, pickupEnabled, draft.fulfillment);
    if (input.lastReply && sameText(reply, input.lastReply))
      reply = `Não entendi. ${orderFollowUpMessage(
        missing[0]!,
        deliveryEnabled,
        pickupEnabled,
        draft.fulfillment,
      )}`;
    return { draft, missing, recommended, complete, action: 'ask', reply };
  }

  if (
    recommended.length &&
    previousStage !== 'confirming' &&
    !lastAsked.some((field) => recommended.includes(field))
  ) {
    draft.stage = 'collecting';
    return {
      draft,
      missing,
      recommended,
      complete,
      action: 'ask',
      reply: orderFollowUpMessage('uberAddress', deliveryEnabled, pickupEnabled, draft.fulfillment),
    };
  }

  const candidate = (input.message ?? '').trim();
  if (
    previousStage === 'confirming' &&
    candidate &&
    looksInformational(candidate) &&
    !askedOrderFields(candidate).length
  ) {
    draft.stage = 'confirming';
    return { draft, missing, recommended, complete, action: 'summary', reply: candidate };
  }

  draft.stage = 'confirming';
  return {
    draft,
    missing,
    recommended,
    complete,
    action: 'summary',
    reply: `${buildOrderSummary(draft, summaryOptions)}\n\nPosso registrar este pedido?`,
  };
}
