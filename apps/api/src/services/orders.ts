import { Schema } from 'mongoose';
import { z } from 'zod';

export type OrderFulfillment = 'UNKNOWN' | 'DELIVERY' | 'PICKUP';
export type OrderStatus = 'AWAITING_REVIEW' | 'CONFIRMED' | 'COMPLETED' | 'CANCELED';
export type OrderDraftStage = 'collecting' | 'confirming';

export type OrderItem = {
  description: string;
  quantity: string;
  notes: string;
};

export type OrderAddress = {
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  postalCode: string;
  reference: string;
};

export type OrderDraft = {
  id: string;
  items: OrderItem[];
  fulfillment: OrderFulfillment;
  address: OrderAddress;
  scheduleText: string;
  scheduledFor?: Date;
  notes: string;
  deliveryQuote?: DeliveryQuote;
  stage: OrderDraftStage;
  stateAssumed?: boolean;
  updatedAt: Date;
};

export type DeliveryQuote = {
  provider: 'uber';
  externalId: string;
  feeCents: number;
  currency: string;
  etaMinutes?: number;
  distanceMeters?: number;
  expiresAt?: string;
  quotedAt: string;
};

export type OrderDeliveryStatus =
  'requested' | 'pending' | 'pickup' | 'in_transit' | 'delivered' | 'canceled';

export type OrderDelivery = {
  provider: 'uber';
  externalId: string;
  status: OrderDeliveryStatus;
  trackingUrl?: string;
  courierName?: string;
  courierPhone?: string;
  courierVehicle?: string;
  courierPlate?: string;
  requestedAt: string;
  updatedAt: string;
  deliveredAt?: string;
};

export type ExistingOrder = {
  id: string;
  status: OrderStatus;
  summary: string;
  cancelReason?: string | null;
  createdAt?: string;
};

export type OrderContext = {
  enabled: boolean;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  draft: OrderDraft | null;
  savedAddress: OrderAddress | null;
  existingOrder?: ExistingOrder | null;
  deliveryQuoteEnabled?: boolean;
  deliveryQuoteConfigured?: boolean;
  defaultCity?: string;
  defaultState?: string;
};

export type OrderNotification = {
  title: string;
  body: string;
  chatId: string;
  tag: string;
  url: string;
};

const trimmed = (max: number) => z.string().trim().max(max);

export const orderItemInput = z.object({
  description: trimmed(200),
  quantity: trimmed(40).default(''),
  notes: trimmed(200).default(''),
});

export const orderAddressInput = z.object({
  street: trimmed(200).default(''),
  number: trimmed(40).default(''),
  complement: trimmed(120).default(''),
  neighborhood: trimmed(120).default(''),
  city: trimmed(120).default(''),
  state: trimmed(60).default(''),
  postalCode: trimmed(20).default(''),
  reference: trimmed(200).default(''),
});

export const orderDecisionSchema = z.object({
  intent: z.enum(['none', 'collect', 'confirm', 'cancel']).default('none'),
  items: z.preprocess(
    (value) => (Array.isArray(value) ? value : []),
    z.array(orderItemInput).max(30),
  ),
  fulfillment: z.enum(['UNKNOWN', 'DELIVERY', 'PICKUP']).default('UNKNOWN'),
  address: z.preprocess(
    (value) => (value && typeof value === 'object' ? value : {}),
    orderAddressInput,
  ),
  scheduleText: trimmed(300).default(''),
  scheduledFor: trimmed(40).default(''),
  notes: trimmed(1000).default(''),
});

export type OrderDecision = z.infer<typeof orderDecisionSchema>;

export const orderUpdateSchema = z
  .object({
    items: z.array(orderItemInput).min(1).max(30),
    fulfillment: z.enum(['DELIVERY', 'PICKUP']),
    address: orderAddressInput,
    scheduleText: trimmed(300).min(1),
    notes: trimmed(1000).default(''),
  })
  .superRefine((data, ctx) => {
    if (!data.items.some((item) => item.description.trim()))
      ctx.addIssue({
        code: 'custom',
        message: 'Informe ao menos um item',
        path: ['items'],
      });
    if (data.fulfillment !== 'DELIVERY') return;
    for (const field of ['street', 'number', 'city'] as const)
      if (!data.address[field].trim())
        ctx.addIssue({
          code: 'custom',
          message: 'Informe o endereço completo para a entrega',
          path: ['address', field],
        });
  });

export const orderAddressFields = [
  'street',
  'number',
  'complement',
  'neighborhood',
  'city',
  'state',
  'postalCode',
  'reference',
] as const;

export function emptyOrderAddress(): OrderAddress {
  return {
    street: '',
    number: '',
    complement: '',
    neighborhood: '',
    city: '',
    state: '',
    postalCode: '',
    reference: '',
  };
}

export function emptyOrderDraft(id: string): OrderDraft {
  return {
    id,
    items: [],
    fulfillment: 'UNKNOWN',
    address: emptyOrderAddress(),
    scheduleText: '',
    notes: '',
    stage: 'collecting',
    stateAssumed: false,
    updatedAt: new Date(),
  };
}

export function normalizeOrderItems(items: OrderItem[]): OrderItem[] {
  return items
    .map((item) => ({
      description: item.description.trim(),
      quantity: item.quantity.trim(),
      notes: item.notes.trim(),
    }))
    .filter((item) => item.description);
}

export function parseScheduledFor(value: string): Date | undefined {
  const text = value.trim();
  if (!text || !/(Z|[+-]\d{2}:\d{2})$/i.test(text)) return undefined;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function formatScheduledFor(value?: Date | string | null, timeZone?: string): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const options = timeZone ? { timeZone } : {};
  const day = new Intl.DateTimeFormat('pt-BR', {
    ...options,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
  const time = new Intl.DateTimeFormat('pt-BR', {
    ...options,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
  return `${day} às ${time}`;
}

function localDateParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return {
    year: value('year'),
    month: value('month'),
    day: value('day'),
    hour: value('hour') % 24,
    minute: value('minute'),
  };
}

function localDateTimeToDate(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
) {
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let instant = target;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const parts = localDateParts(new Date(instant), timeZone);
    const current = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
    const difference = target - current;
    if (!difference) break;
    instant += difference;
  }
  return new Date(instant);
}

/**
 * Lê a hora dita pelo cliente no próprio texto do agendamento. Serve para
 * conferir o horário normalizado devolvido pela IA, que pode usar outro fuso.
 */
export function parseScheduleClock(scheduleText: string) {
  const text = normalizedText(scheduleText).replace(/\s+/g, ' ').trim();
  if (!text) return null;
  if (/\bmeio[\s-]dia\b/.test(text)) return { hour: 12, minute: 0 };
  if (/\bmeia[\s-]noite\b/.test(text)) return { hour: 0, minute: 0 };
  let hour: number | null = null;
  let minute = 0;
  const timeMatch = text.match(/\b(\d{1,2})\s*(?::\s*(\d{2})|h\s*(\d{2})?|horas?\b)/);
  if (timeMatch) {
    hour = Number(timeMatch[1]);
    minute = Number(timeMatch[2] ?? timeMatch[3] ?? 0);
  } else {
    const hourMatch =
      text.match(/\b(?:as|a)\s+(\d{1,2})\b/) ??
      text.match(/\b(\d{1,2})\s+(?:da|de)\s+(?:manha|tarde|noite)\b/);
    if (hourMatch) hour = Number(hourMatch[1]);
  }
  if (hour === null || !Number.isFinite(hour) || hour > 23 || minute > 59) return null;
  if (hour < 12 && /\b(?:da|de|a|as)\s+(?:tarde|noite)\b/.test(text)) hour += 12;
  return { hour, minute };
}

/**
 * Corrige o horário normalizado quando ele não bate com a hora escrita pelo
 * cliente. O dia local é preservado e o fuso usado é o da conta.
 */
export function alignScheduledFor(
  scheduleText: string,
  scheduledFor: Date | string | null | undefined,
  timeZone?: string,
) {
  if (!scheduledFor) return undefined;
  const date = scheduledFor instanceof Date ? scheduledFor : new Date(scheduledFor);
  if (Number.isNaN(date.getTime())) return date;
  if (!timeZone) return date;
  const clock = parseScheduleClock(scheduleText);
  if (!clock) return date;
  const parts = localDateParts(date, timeZone);
  if (parts.hour === clock.hour && parts.minute === clock.minute) return date;
  return localDateTimeToDate(
    parts.year,
    parts.month,
    parts.day,
    clock.hour,
    clock.minute,
    timeZone,
  );
}

function normalizedText(value: string) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const daySchedulePattern =
  /\b(hoje|amanha|depois de amanha|segunda(?:-feira)?|terca(?:-feira)?|quarta(?:-feira)?|quinta(?:-feira)?|sexta(?:-feira)?|sabado|domingo|dia \d{1,2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|fim de semana|semana que vem|proxima semana|daqui a \d+|em \d+ (?:hora|horas|minuto|minutos|dia|dias))\b/;
const timeSchedulePattern =
  /\b\d{1,2}\s*(?::\d{2}|h(?:\d{1,2})?(?:s|rs)?\b|horas?\b)|\b(agora|o quanto antes|assim que possivel|imediatamente)\b/;
const periodSchedulePattern = /\b(manha|tarde|noite|madrugada|meio[\s-]dia)\b/;

/** Indica se a mensagem atual fala de quando receber ou retirar. */
export function messageMentionsSchedule(question: string) {
  const text = normalizedText(question).replace(/\s+/g, ' ').trim();
  if (!text) return false;
  const withoutGreeting = text.replace(/\b(boa tarde|boa noite|bom dia)\b/g, ' ');
  return (
    daySchedulePattern.test(text) ||
    timeSchedulePattern.test(text) ||
    periodSchedulePattern.test(withoutGreeting)
  );
}

/**
 * Extrai um agendamento explícito da mensagem atual. O foco são os pedidos
 * imediatos ("agora", "o quanto antes"), que não podem ser confundidos com o
 * horário guardado no rascunho.
 */
export function customerScheduleFromMessage(question: string): string | null {
  const text = normalizedText(question).replace(/\s+/g, ' ').trim();
  if (!text) return null;
  if (/\bo quanto antes\b/.test(text)) return 'o quanto antes';
  if (/\bassim que (?:possivel|der)\b/.test(text)) return 'assim que possível';
  if (/\bimediatamente\b/.test(text)) return 'imediatamente';
  if (
    /\b(entrega|entregar|receber|retirada|retirar|pedido|enviar|manda|mandar|horario|quando)\b/.test(
      text,
    ) ||
    /\b(quero|preciso|seria|fazer|pode ser)\b[^.!?]{0,20}\bagora\b/.test(text) ||
    /^(?:agora|agora mesmo|para agora|pra agora)[.!]*$/.test(text)
  ) {
    if (/\bagora\b/.test(text)) return 'agora';
  }
  return null;
}

/**
 * "pra hoje" e "amanhã" definem o dia, mas não o horário. Nesses casos o
 * atendimento precisa perguntar a hora antes de fechar o pedido, para que a
 * data normalizada (`scheduledFor`) seja gravada de forma útil.
 */
export function scheduleNeedsTime(scheduleText: string) {
  const text = normalizedText(scheduleText).replace(/\s+/g, ' ').trim();
  if (!text) return false;
  const hasDay =
    /\b(hoje|amanha|depois de amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo|dia \d{1,2}|\d{1,2}\/\d{1,2})\b/.test(
      text,
    );
  const hasTime =
    /\b\d{1,2}\s*(?::\d{2}|h(?:\d{1,2})?(?:s|rs)?\b|horas?\b)|\b(agora|o quanto antes|assim que possivel|imediatamente)\b/.test(
      text,
    );
  return hasDay && !hasTime;
}

function cloneDraft(draft: OrderDraft): OrderDraft {
  return {
    ...draft,
    items: draft.items.map((item) => ({ ...item })),
    address: { ...draft.address },
    scheduledFor: draft.scheduledFor ? new Date(draft.scheduledFor) : undefined,
    updatedAt: new Date(draft.updatedAt),
  };
}

export function mergeOrderDraft(
  current: OrderDraft | null,
  decision: OrderDecision,
  id: string,
  options: { timeZone?: string } = {},
): OrderDraft {
  const draft = current ? cloneDraft(current) : emptyOrderDraft(id);
  const items = normalizeOrderItems(decision.items);
  if (items.length || !draft.items.length) draft.items = items;
  if (decision.fulfillment !== 'UNKNOWN' && decision.fulfillment !== draft.fulfillment) {
    draft.fulfillment = decision.fulfillment;
    draft.deliveryQuote = undefined;
  }
  let addressChanged = false;
  for (const field of orderAddressFields) {
    const value = decision.address[field].trim();
    if (field === 'state' && value) draft.stateAssumed = false;
    if (value && value !== draft.address[field]) {
      draft.address[field] = value;
      addressChanged = true;
    }
  }
  if (addressChanged) draft.deliveryQuote = undefined;
  const scheduleText = decision.scheduleText.trim();
  if (scheduleText) {
    const changed = scheduleText !== draft.scheduleText.trim();
    if (changed || !draft.scheduledFor)
      draft.scheduledFor = parseScheduledFor(decision.scheduledFor);
    draft.scheduleText = scheduleText;
  }
  if (draft.scheduledFor)
    draft.scheduledFor = alignScheduledFor(
      draft.scheduleText,
      draft.scheduledFor,
      options.timeZone,
    );
  const notes = decision.notes.trim();
  if (notes) draft.notes = notes;
  draft.updatedAt = new Date();
  return draft;
}

/**
 * Aplica o endereço obtido de uma localização compartilhada no WhatsApp.
 * A localização substitui o endereço anterior; complemento e referência só
 * permanecem quando a rua continua a mesma.
 */
export function applyLocationAddress(draft: OrderDraft, location: Partial<OrderAddress>) {
  const next = emptyOrderAddress();
  for (const field of orderAddressFields) next[field] = String(location[field] || '').trim();
  const useful = ['street', 'number', 'neighborhood', 'city', 'state', 'postalCode'].some(
    (field) => next[field as keyof OrderAddress],
  );
  if (!useful) return false;
  const sameStreet = !!next.street && next.street === draft.address.street;
  if (sameStreet) {
    if (!next.number) next.number = draft.address.number;
    if (!next.neighborhood) next.neighborhood = draft.address.neighborhood;
    if (!next.city) next.city = draft.address.city;
    if (!next.state) next.state = draft.address.state;
    if (!next.postalCode) next.postalCode = draft.address.postalCode;
    const sameNumber =
      !next.number || !draft.address.number || next.number === draft.address.number;
    next.complement = sameNumber ? draft.address.complement : '';
    next.reference = sameNumber ? draft.address.reference : '';
  }
  const changed = orderAddressFields.some((field) => next[field] !== draft.address[field]);
  if (!changed) return false;
  draft.address = next;
  draft.deliveryQuote = undefined;
  if (next.state) draft.stateAssumed = false;
  draft.updatedAt = new Date();
  return true;
}

export function applyDefaultCity(draft: OrderDraft, city?: string | null) {
  const value = String(city || '').trim();
  if (value && !draft.address.city.trim()) draft.address.city = value;
}

export function applyDefaultState(draft: OrderDraft, state?: string | null) {
  const value = String(state || 'MS')
    .trim()
    .toUpperCase();
  if (value && draft.fulfillment === 'DELIVERY' && !draft.address.state.trim()) {
    draft.address.state = value;
    draft.stateAssumed = true;
  }
}

export function normalizeFulfillment(
  draft: OrderDraft,
  deliveryEnabled: boolean,
  pickupEnabled: boolean,
): OrderFulfillment {
  if (draft.fulfillment !== 'UNKNOWN') return draft.fulfillment;
  if (deliveryEnabled && !pickupEnabled) return 'DELIVERY';
  if (pickupEnabled && !deliveryEnabled) return 'PICKUP';
  return 'UNKNOWN';
}

export function missingOrderFields(
  draft: OrderDraft,
  deliveryEnabled: boolean,
  pickupEnabled: boolean,
): string[] {
  const missing: string[] = [];
  if (!draft.items.length) missing.push('items');
  const fulfillment = normalizeFulfillment(draft, deliveryEnabled, pickupEnabled);
  const disabled =
    (fulfillment === 'DELIVERY' && !deliveryEnabled) ||
    (fulfillment === 'PICKUP' && !pickupEnabled);
  if (fulfillment === 'UNKNOWN' || disabled) missing.push('fulfillment');
  if (fulfillment === 'DELIVERY' && deliveryEnabled) {
    for (const field of ['street', 'number', 'city'] as const)
      if (!draft.address[field].trim()) missing.push(`address.${field}`);
  }
  const scheduleText = draft.scheduleText.trim();
  if (!scheduleText) missing.push('schedule');
  else if (!draft.scheduledFor && scheduleNeedsTime(scheduleText)) missing.push('schedule.time');
  return missing;
}

export function isOrderComplete(
  draft: OrderDraft,
  deliveryEnabled: boolean,
  pickupEnabled: boolean,
) {
  return missingOrderFields(draft, deliveryEnabled, pickupEnabled).length === 0;
}

export function orderStatusLabel(status: OrderStatus) {
  return (
    {
      AWAITING_REVIEW: 'aguardando confirmação da equipe',
      CONFIRMED: 'confirmado, aguardando entrega ou retirada',
      COMPLETED: 'finalizado',
      CANCELED: 'cancelado',
    } as Record<OrderStatus, string>
  )[status];
}

export function looksLikeOrderStatus(question: string) {
  const text = question
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return /\b(como (esta|estao|ficou)|qual (o )?status|status do|andamento|situacao|acompanhar|ja (saiu|chegou|foi entregue|esta pronto)|quando (chega|sai|fica pronto)|meu pedido (esta|foi|ja|chegou|saiu)|minha encomenda (esta|foi|ja|chegou|saiu))\b/.test(
    text,
  );
}

export function looksLikeOrderIntent(question: string) {
  if (looksLikeOrderStatus(question)) return false;
  const text = question
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return /encomend|pedid|quero comprar|gostaria de comprar|fazer uma compra|quero pedir (um|uma|dois|duas|\d)|quero (levar|receber|comprar|pedir|encomendar)|gostaria de (levar|receber|comprar|pedir|encomendar)|preciso comprar|preciso de .*\b\d+|vou querer|me (manda|separa|separe)|me ve .*\b\d+|(quero|gostaria de) .*\b\d+(?:[.,]\d+)?\s*(kg|quilo|quilos|litro|litros|unidade|unidades|pacote|pacotes|caixa|caixas)\b/.test(
    text,
  );
}

export function missingFieldLabel(field: string) {
  const labels: Record<string, string> = {
    items: 'os itens e as quantidades',
    fulfillment: 'se prefere entrega ou retirada',
    'address.street': 'a rua do endereço',
    'address.number': 'o número do endereço',
    'address.city': 'a cidade',
    'address.neighborhood': 'o bairro',
    'address.state': 'a UF do endereço',
    'address.postalCode': 'o CEP do endereço',
    schedule: 'o dia e o horário para receber ou retirar',
    'schedule.time': 'o horário para receber ou retirar',
  };
  return labels[field] || 'os dados que faltam';
}

export function orderFollowUpMessage(
  field: string,
  deliveryEnabled: boolean,
  pickupEnabled: boolean,
  fulfillment: OrderFulfillment,
) {
  switch (field) {
    case 'items':
      return 'O que você gostaria de incluir no pedido? Pode me dizer os itens e as quantidades.';
    case 'fulfillment':
      if (deliveryEnabled && !pickupEnabled)
        return 'A entrega é a única opção disponível. Posso seguir com a entrega?';
      if (pickupEnabled && !deliveryEnabled)
        return 'A retirada na loja é a única opção disponível. Posso seguir com a retirada?';
      return 'Você prefere entrega ou retirada na loja?';
    case 'address.street':
      return 'Qual o endereço completo para a entrega? Informe rua, número e cidade ou compartilhe sua localização pelo WhatsApp.';
    case 'address.number':
      return 'Qual o número do endereço?';
    case 'address.neighborhood':
      return 'Qual o bairro? (opcional)';
    case 'address.city':
      return 'Qual a cidade?';
    case 'address.state':
      return 'Qual a UF (estado) do endereço?';
    case 'address.postalCode':
      return 'Qual o CEP do endereço? Ele ajuda a Uber a localizar a entrega.';
    case 'uberAddress':
      return 'Para a Uber calcular a entrega, pode confirmar o CEP e o bairro? Se não souber algum, a equipe confirma depois.';
    case 'schedule':
      return fulfillment === 'PICKUP'
        ? 'Para quando você quer retirar na loja?'
        : 'Para quando você quer receber? Pode ser "o quanto antes" ou um dia e horário.';
    case 'schedule.time':
      return fulfillment === 'PICKUP'
        ? 'Para que horas você quer retirar na loja?'
        : 'Para que horas você quer receber?';
    default:
      return 'Pode me passar mais alguns dados para concluir o pedido?';
  }
}

export function formatOrderAddress(
  address: OrderAddress,
  options: { includeState?: boolean } = {},
) {
  const line = [address.street, address.number].filter(Boolean).join(', ');
  const city = [address.city, options.includeState === false ? '' : address.state]
    .filter(Boolean)
    .join('/');
  return [
    line,
    address.complement,
    address.neighborhood,
    city,
    address.postalCode ? `CEP ${address.postalCode}` : '',
    address.reference ? `Referência: ${address.reference}` : '',
  ]
    .filter(Boolean)
    .join(', ');
}

export function buildOrderSummary(
  draft: Pick<OrderDraft, 'items' | 'fulfillment' | 'address' | 'scheduleText' | 'notes'> & {
    stateAssumed?: boolean;
    scheduledFor?: Date | string | null;
  },
  options: { timeZone?: string } = {},
) {
  const lines: string[] = [];
  if (draft.items.length)
    lines.push(
      `Itens: ${draft.items
        .map((item) => {
          const quantity = item.quantity.trim();
          const prefix = quantity
            ? /^\d+([.,]\d+)?$/.test(quantity)
              ? `${quantity}x `
              : `${quantity} `
            : '';
          return `${prefix}${item.description}${item.notes ? ` (${item.notes})` : ''}`;
        })
        .join('; ')}`,
    );
  if (draft.fulfillment === 'DELIVERY')
    lines.push(
      `Entrega: ${formatOrderAddress(draft.address, { includeState: !draft.stateAssumed })}`,
    );
  else if (draft.fulfillment === 'PICKUP') lines.push('Retirada na loja');
  if (draft.scheduleText) {
    const scheduledLabel = formatScheduledFor(draft.scheduledFor, options.timeZone);
    lines.push(`Quando: ${draft.scheduleText}${scheduledLabel ? ` (${scheduledLabel})` : ''}`);
  }
  if (draft.notes) lines.push(`Observações: ${draft.notes}`);
  return lines.join('\n');
}

export function seedSavedAddress(
  draft: OrderDraft,
  saved: OrderAddress | null | undefined,
  decision: OrderDecision,
) {
  if (!saved) return;
  const decisionHasAddress = orderAddressFields.some((field) => decision.address[field].trim());
  const draftHasAddress = orderAddressFields.some((field) => draft.address[field].trim());
  if (decisionHasAddress || draftHasAddress) return;
  draft.address = { ...saved };
}

export function hasDeliveryAddress(address?: OrderAddress | null) {
  if (!address) return false;
  return (['street', 'number', 'city'] as const).every((field) =>
    String(address[field] || '').trim(),
  );
}

export function hasUberAddress(address?: OrderAddress | null) {
  if (!address) return false;
  return (
    hasDeliveryAddress(address) && String(address.postalCode || '').replace(/\D/g, '').length >= 8
  );
}

export function uberAddressFields(draft: Pick<OrderDraft, 'fulfillment' | 'address'>) {
  if (draft.fulfillment !== 'DELIVERY') return [];
  const missing: string[] = [];
  if (String(draft.address.postalCode || '').replace(/\D/g, '').length < 8)
    missing.push('address.postalCode');
  if (!String(draft.address.neighborhood || '').trim()) missing.push('address.neighborhood');
  return missing;
}

/** A cotação só pode existir para entrega habilitada, configurada e com endereço completo. */
export function canQuoteDelivery(input: {
  fulfillment: OrderFulfillment;
  deliveryEnabled: boolean;
  deliveryQuoteEnabled?: boolean;
  deliveryQuoteConfigured?: boolean;
  address?: OrderAddress | null;
}) {
  return (
    input.fulfillment === 'DELIVERY' &&
    input.deliveryEnabled &&
    !!input.deliveryQuoteEnabled &&
    !!input.deliveryQuoteConfigured &&
    hasUberAddress(input.address)
  );
}

export function parseFulfillmentAnswer(text: string): 'DELIVERY' | 'PICKUP' | null {
  const value = normalizedText(text).replace(/\s+/g, ' ').trim();
  if (!value || value.includes('?')) return null;
  if (
    /\b(nao|nunca|sem)\b/.test(value) &&
    /\b(entrega|entregar|delivery|retirada|retirar|buscar|pegar)\b/.test(value)
  )
    return null;
  const pickup = /\b(retirada|retirar|buscar|pegar|pickup)\b/.test(value);
  const delivery =
    /\b(entrega|entregar|delivery|receber|recebimento)\b/.test(value) || /\bem casa\b/.test(value);
  if (pickup && delivery) return null;
  if (pickup) return 'PICKUP';
  if (delivery) return 'DELIVERY';
  return null;
}

export function looksLikeAffirmative(question: string) {
  const tokens = normalizedText(question)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (!tokens.length) return false;
  const allowed = new Set([
    'sim',
    's',
    'ok',
    'okay',
    'beleza',
    'blz',
    'pode',
    'ser',
    'fechado',
    'combinado',
    'perfeito',
    'isso',
    'mesmo',
    'correto',
    'certo',
    'esta',
    'ta',
    'tudo',
    'bom',
    'entao',
    'manda',
    'confirmo',
    'confirmado',
    'por',
    'favor',
  ]);
  const strong = new Set([
    'sim',
    's',
    'ok',
    'okay',
    'beleza',
    'blz',
    'pode',
    'fechado',
    'combinado',
    'perfeito',
    'isso',
    'correto',
    'certo',
    'ta',
    'manda',
    'confirmo',
    'confirmado',
  ]);
  return tokens.every((token) => allowed.has(token)) && tokens.some((token) => strong.has(token));
}

export function looksLikeConfirmation(question: string) {
  const text = question
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return /\b(sim|confirmo|confirmar|pode registrar|pode confirmar|esta correto|isso mesmo|fechado)\b/.test(
    text,
  );
}

export const defaultOrderReceivedMessage =
  'Perfeito! Registrei seu pedido e enviei para um atendente confirmar. Ele responde por aqui.';

export function orderReceivedMessage(template: string, summary: string) {
  const text = (template.trim() || defaultOrderReceivedMessage).replace(
    /\{\{\s*resumo\s*\}\}/gi,
    () => summary,
  );
  return text.trim();
}

export function isOrderDraftFresh(draft: OrderDraft, now = new Date(), hours = 24) {
  const updatedAt = new Date(draft.updatedAt).getTime();
  return Number.isFinite(updatedAt) && now.getTime() - updatedAt <= hours * 3600000;
}

/**
 * Monta o filtro de busca da fila de pedidos. Aceita telefone, resumo,
 * itens, endereço, nome do contato, número amigável (#12) e o ID completo.
 */
export function buildOrderSearchFilter(search?: string | null) {
  const term = String(search || '')
    .trim()
    .replace(/^#/, '');
  if (!term) return undefined;
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const fields = [
    'chatId',
    'contactName',
    'summary',
    'items.description',
    'address.street',
    'address.neighborhood',
    'address.city',
  ];
  const filters: Record<string, unknown>[] = fields.map((field) => ({
    [field]: { $regex: escaped, $options: 'i' },
  }));
  if (/^\d+$/.test(term)) filters.push({ number: Number(term) });
  if (/^[a-f0-9]{24}$/i.test(term)) filters.push({ _id: term });
  return { $or: filters };
}

export function formatBRL(cents: number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
    Math.max(0, Math.round(cents)) / 100,
  );
}

export function orderPayableCents(orderValueCents: number, deliveryFeeCents: number) {
  return Math.max(0, Number(orderValueCents) || 0) + Math.max(0, Number(deliveryFeeCents) || 0);
}

export function orderDeliveryFeeCents(order: {
  fulfillment?: string | null;
  deliveryFeeWaived?: boolean | null;
  deliveryFeeCents?: number | null;
  quote?: { feeCents?: number | null } | null;
}) {
  if (order.fulfillment !== 'DELIVERY' || order.deliveryFeeWaived) return 0;
  const fee = order.quote?.feeCents ?? order.deliveryFeeCents ?? 0;
  return Math.max(0, Number(fee) || 0);
}

export function formatDeliveryQuoteLine(quote: DeliveryQuote) {
  const fee = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: quote.currency || 'BRL',
  }).format(quote.feeCents / 100);
  return `Entrega: ${fee}${quote.etaMinutes ? `, cerca de ${quote.etaMinutes} min` : ''}.`;
}

export function buildOrderConfirmedMessage(
  template: string,
  orderValueCents: number,
  deliveryFeeCents: number,
  options: { deliveryFeeWaived?: boolean; paymentLink?: string } = {},
) {
  const waived = !!options.deliveryFeeWaived;
  const chargedDelivery = waived ? 0 : Math.max(0, deliveryFeeCents);
  const total = Math.max(0, orderValueCents) + chargedDelivery;
  let text = template.trim();
  if (!String(options.paymentLink || '').trim() && /\{\{\s*link_pagamento\s*\}\}/i.test(text)) {
    text = text
      .split(/\r?\n/)
      .filter((line) => !/\{\{\s*link_pagamento\s*\}\}/i.test(line))
      .join('\n')
      .trim();
  }
  const hasPlaceholder = /\{\{\s*(total|valor_pedido|entrega)\s*\}\}/i.test(text);
  const hasPaymentLink = /\{\{\s*link_pagamento\s*\}\}/i.test(text);
  const rendered = text.replace(
    /\{\{\s*(total|valor_pedido|entrega|link_pagamento)\s*\}\}/gi,
    (_, key: string) => {
      const name = key.toLowerCase();
      if (name === 'total') return formatBRL(total);
      if (name === 'valor_pedido') return formatBRL(orderValueCents);
      if (name === 'link_pagamento') return String(options.paymentLink || '').trim();
      return waived ? 'gratuito' : formatBRL(chargedDelivery);
    },
  );
  if (hasPaymentLink && !String(options.paymentLink || '').trim()) {
    return rendered
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  if (hasPlaceholder || total <= 0) return rendered;
  return `${rendered}${rendered ? '\n\n' : ''}Total: ${formatBRL(total)}`;
}

export function buildOrderCanceledMessage(template: string, reason: string) {
  const text = template.trim();
  if (!text) return '';
  const trimmedReason = reason.trim();
  if (!trimmedReason) {
    return text
      .split(/\r?\n/)
      .filter((line) => !/\{\{\s*motivo\s*\}\}/i.test(line))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  return text.replace(/\{\{\s*motivo\s*\}\}/gi, () => trimmedReason).trim();
}

export function simulationOrderNotification(order: { _id: unknown }) {
  return {
    title: 'Simulação: novo pedido para confirmar',
    body: 'Teste local: o pedido foi registrado e aguarda revisão na página Pedidos.',
    chatId: '__simulation__',
    tag: `order-simulation-${String(order._id)}`,
    url: '/#orders',
  };
}

export function buildOrderNotification(
  order: { _id: unknown; chatId: string },
  contactName?: string | null,
): OrderNotification {
  const phone = String(order.chatId).split('@')[0];
  const safeName = typeof contactName === 'string' ? contactName.trim() : '';
  const who = safeName && safeName !== '[object Object]' ? safeName : phone;
  return {
    title: 'Novo pedido para confirmar',
    body: `Cliente ${who} enviou um pedido. Abra o painel para revisar.`,
    chatId: order.chatId,
    tag: `order-${String(order._id)}`,
    url: `/?chat=${encodeURIComponent(order.chatId)}#inbox`,
  };
}

const orderItemSubSchema = new Schema(
  {
    description: { type: String, default: '' },
    quantity: { type: String, default: '' },
    notes: { type: String, default: '' },
  },
  { _id: false },
);

const orderAddressSubSchema = new Schema(
  {
    street: { type: String, default: '' },
    number: { type: String, default: '' },
    complement: { type: String, default: '' },
    neighborhood: { type: String, default: '' },
    city: { type: String, default: '' },
    state: { type: String, default: '' },
    postalCode: { type: String, default: '' },
    reference: { type: String, default: '' },
  },
  { _id: false },
);

const orderDeliverySubSchema = new Schema(
  {
    provider: { type: String, enum: ['uber'], required: true },
    externalId: { type: String, required: true },
    status: {
      type: String,
      enum: ['requested', 'pending', 'pickup', 'in_transit', 'delivered', 'canceled'],
      default: 'requested',
    },
    trackingUrl: String,
    courierName: String,
    courierPhone: String,
    courierVehicle: String,
    courierPlate: String,
    requestedAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
    deliveredAt: String,
  },
  { _id: false },
);

const deliveryQuoteSubSchema = new Schema(
  {
    provider: { type: String, enum: ['uber'], required: true },
    externalId: { type: String, required: true },
    feeCents: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'BRL' },
    etaMinutes: Number,
    distanceMeters: Number,
    expiresAt: String,
    quotedAt: { type: String, required: true },
  },
  { _id: false },
);

export const orderDraftSubSchema = new Schema(
  {
    id: { type: String, required: true },
    items: { type: [orderItemSubSchema], default: [] },
    fulfillment: {
      type: String,
      enum: ['UNKNOWN', 'DELIVERY', 'PICKUP'],
      default: 'UNKNOWN',
    },
    address: { type: orderAddressSubSchema, default: () => emptyOrderAddress() },
    scheduleText: { type: String, default: '' },
    scheduledFor: Date,
    notes: { type: String, default: '' },
    deliveryQuote: { type: deliveryQuoteSubSchema, default: undefined },
    stage: { type: String, enum: ['collecting', 'confirming'], default: 'collecting' },
    stateAssumed: { type: Boolean, default: false },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

export {
  orderItemSubSchema,
  orderAddressSubSchema,
  deliveryQuoteSubSchema,
  orderDeliverySubSchema,
};
