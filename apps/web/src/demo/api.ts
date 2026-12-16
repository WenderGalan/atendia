// Mock completo da API usado apenas no modo demonstração (VITE_DEMO=true).
// Intercepta `fetch('/api/...')` no navegador e responde no mesmo formato da API Fastify,
// mantendo o estado em memória. Nenhuma requisição sai do navegador.
//
// MANUTENÇÃO: sempre que uma rota, campo ou formato consumido pelo painel mudar
// (useAppController.ts, HomePage.vue, ResultsPage.vue e componentes), atualize o handler correspondente aqui.

import { renderOrderCanceledMessage, renderOrderConfirmedMessage } from '../utils/orderMessage';
import { formatOrderItem } from '../utils/orderItems';
import { formatOrderScheduledFor } from '../utils/orderSchedule';
import {
  buildDashboard,
  cannedReply,
  demoSession,
  DEMO_USER,
  initialCategories,
  initialChats,
  initialMessages,
  initialNotifications,
  initialOrders,
  initialSettings,
  initialTopics,
  withFooter,
  type DemoCategory,
  type DemoChat,
  type DemoKnowledgeRun,
  type DemoKnowledgeSuggestion,
  type DemoMessage,
  type DemoNotification,
  type DemoOrder,
  type DemoSettings,
  type DemoTopic,
} from './data';

type SimulationState = 'AI' | 'WAITING_HUMAN' | 'HUMAN';

type SimulationSnapshot = { items: DemoMessage[]; state: SimulationState };

type Context = {
  params: string[];
  query: URLSearchParams;
  body: Record<string, any>;
  signal?: AbortSignal | null;
};

type Route = {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: RegExp;
  handler: (context: Context) => unknown | Promise<unknown>;
};

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const nowIso = () => new Date().toISOString();
const nowSeconds = () => Math.floor(Date.now() / 1000);

const categoryKey = (name: string) =>
  name
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR');

const state = {
  user: { ...DEMO_USER },
  session: { ...demoSession } as {
    status: string;
    connectedNumber: string | null;
    reason: string | null;
    lastConnectedAt: string | null;
  },
  settings: clone(initialSettings),
  chats: clone(initialChats) as DemoChat[],
  messages: new Map<string, DemoMessage[]>(
    Object.entries(clone(initialMessages)) as [string, DemoMessage[]][],
  ),
  topics: clone(initialTopics) as DemoTopic[],
  categories: clone(initialCategories) as DemoCategory[],
  orders: clone(initialOrders) as DemoOrder[],
  payments: [
    {
      id: 'demo-payment-1',
      orderId: 'demo-order-4',
      orderNumber: initialOrders.find((order) => order._id === 'demo-order-4')?.number || 1004,
      chatId: initialOrders.find((order) => order._id === 'demo-order-4')?.chatId || '',
      contactName: 'Cliente da demonstração',
      amountCents: 13500,
      paidAmountCents: 0,
      currency: 'BRL',
      orderValueCents: 12000,
      deliveryFeeCents: 1500,
      deliveryFeeWaived: false,
      testEnvironment: true,
      state: 'awaiting',
      label: 'Aguardando pagamento',
      providerState: 'awaiting',
      providerLabel: 'Aguardando pagamento',
      checkoutUrl: 'https://www.mercadopago.com.br/demo',
      linkExpiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(),
      linkOpen: true,
      createdAt: nowIso(),
      stateUpdatedAt: nowIso(),
      lastSyncedAt: null,
      paidAt: null,
      linkDeliveryStatus: 'sent',
      linkDeliveryError: '',
      customerConfirmationStatus: 'pending',
      customerConfirmationAt: null,
      customerConfirmationError: '',
      manualResolution: null,
      manualAudit: [],
      attempts: [],
      links: [],
    },
  ] as any[],
  notifications: clone(initialNotifications) as DemoNotification[],
  knowledgeRuns: [] as DemoKnowledgeRun[],
  simulation: {
    items: [] as DemoMessage[],
    state: 'AI' as SimulationState,
  },
  sequence: 0,
};

const uid = (prefix: string) => {
  state.sequence += 1;
  return `${prefix}-${nowSeconds().toString(36)}-${state.sequence}`;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });

const fail = (message: string, status = 400) => json({ error: message }, status);

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : [];

const chatById = (chatId: string) => state.chats.find((chat) => chat.chatId === chatId);

const touchChat = (chat: DemoChat, body: string) => {
  chat.lastMessage = { body, timestamp: nowSeconds() };
};

const orderSummary = (order: DemoOrder) => {
  const lines: string[] = [];
  if (order.items.length)
    lines.push(`Itens: ${order.items.map((item) => formatOrderItem(item)).join('; ')}`);
  if (order.fulfillment === 'DELIVERY')
    lines.push(
      `Entrega: ${[
        [order.address.street, order.address.number].filter(Boolean).join(', '),
        order.address.neighborhood,
        order.address.city,
      ]
        .filter(Boolean)
        .join(', ')}`,
    );
  else lines.push('Retirada na loja');
  if (order.scheduleText) {
    const scheduledLabel = formatOrderScheduledFor(order.scheduledFor, 'America/Campo_Grande');
    lines.push(`Quando: ${order.scheduleText}${scheduledLabel ? ` (${scheduledLabel})` : ''}`);
  }
  if (order.notes) lines.push(`Observações: ${order.notes}`);
  return lines.join('\n');
};

const orderChatPayload = (chatId: string) => {
  const order = state.orders.find((item) => item.chatId === chatId && item.status !== 'CANCELED');
  return order
    ? {
        _id: order._id,
        status: order.status,
        summary: order.summary,
        createdAt: order.createdAt,
      }
    : null;
};

const demoStandaloneDeliveries: any[] = [
  {
    _id: 'demo-delivery-1',
    number: 5001,
    provider: 'uber',
    status: 'in_transit',
    trackingUrl: 'https://www.ubereats.com/orders/demo',
    courierName: 'Carlos M.',
    courierVehicle: 'Moto',
    courierPlate: 'ABC-1D23',
    quote: {
      provider: 'uber',
      externalId: 'demo-standalone-quote-1',
      feeCents: 980,
      currency: 'BRL',
      etaMinutes: 18,
      expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
      quotedAt: new Date(Date.now() - 20 * 60_000).toISOString(),
    },
    recipientName: 'Marina Alves',
    recipientPhone: '5567981112222',
    packageDescription: 'Envelope com documentos',
    packageQuantity: 1,
    weightKg: 0.5,
    dimensions: '30 × 20 × 5 cm',
    dropoffAddress: {
      street: 'Rua das Palmeiras',
      number: '45',
      complement: 'Sala 2',
      neighborhood: 'Jardim América',
      city: 'Campo Grande',
      state: 'MS',
      postalCode: '79000-000',
      reference: 'Recepção',
    },
    createdAt: new Date(Date.now() - 20 * 60_000).toISOString(),
    requestedAt: new Date(Date.now() - 18 * 60_000).toISOString(),
    updatedAt: new Date(Date.now() - 2 * 60_000).toISOString(),
  },
];

const settingsPayload = () => {
  const { uberClientSecret, mercadoPagoAccessToken, mercadoPagoWebhookSecret, ...rest } =
    state.settings;
  return {
    ...rest,
    uberClientSecret: '',
    uberClientSecretSet: state.settings.uberClientSecretSet || !!uberClientSecret,
    mercadoPagoAccessToken: '',
    mercadoPagoWebhookSecret: '',
    mercadoPagoAccessTokenSet: state.settings.mercadoPagoAccessTokenSet || !!mercadoPagoAccessToken,
    mercadoPagoWebhookSecretSet:
      state.settings.mercadoPagoWebhookSecretSet || !!mercadoPagoWebhookSecret,
    mercadoPagoPublicApiConfigured: true,
    attendantTimeZone: 'America/Campo_Grande',
    aiConfigured: true,
    audioConfigured: true,
    imageConfigured: true,
  };
};

const demoPaymentForOrder = (orderId: string) =>
  state.payments.find((payment) => payment.orderId === orderId);
const demoPaymentSummary = (payment: any) =>
  payment
    ? {
        id: payment.id,
        state: payment.state,
        label: payment.label,
        providerState: payment.providerState,
        amountCents: payment.amountCents,
        paidAmountCents: payment.paidAmountCents,
        paidAt: payment.paidAt,
        manuallyConfirmed: !!payment.manualResolution?.active,
      }
    : null;

const ACTIVE_DELIVERY_STATUSES = ['requested', 'pending', 'pickup', 'in_transit'];

const demoDateKey = (value: string | Date, bucket: 'day' | 'month') => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  if (bucket === 'month') return `${year}-${month}`;
  return `${year}-${month}-${String(date.getDate()).padStart(2, '0')}`;
};

const demoWithin = (value: string | Date | null | undefined, from: Date, to: Date) => {
  if (!value) return false;
  const time = new Date(value).getTime();
  return Number.isFinite(time) && time >= from.getTime() && time < to.getTime();
};

const resultsBounds = (query: URLSearchParams) => {
  const all = query.get('all') === 'true';
  const to = query.get('to') ? new Date(String(query.get('to'))) : new Date();
  const from = all
    ? new Date(0)
    : query.get('from')
      ? new Date(String(query.get('from')))
      : new Date(to.getTime() - 7 * 24 * 60 * 60 * 1000);
  return { all, from, to, bucket: (all ? 'month' : 'day') as 'day' | 'month' };
};

const countSum = (rows: Map<string, number>) =>
  [...rows.values()].reduce((total, value) => total + value, 0);

const increment = (rows: Map<string, number>, key: string) => {
  if (!key) return;
  rows.set(key, (rows.get(key) || 0) + 1);
};

const orderPreview = (order: DemoOrder) => ({
  _id: order._id,
  number: order.number,
  chatId: order.chatId,
  contactName: order.contactName || '',
  summary: order.summary || '',
  scheduleText: order.scheduleText || '',
  scheduledFor: order.scheduledFor || null,
  fulfillment: order.fulfillment,
  status: order.status,
  totalCents: order.totalCents || 0,
  createdAt: order.createdAt,
});

const demoHomeOverview = () => {
  const ordersEnabled = state.settings.ordersEnabled;
  const deliveriesEnabled = state.settings.deliveryQuoteEnabled;
  const awaitingReview = state.orders.filter((order) => order.status === 'AWAITING_REVIEW');
  const confirmed = state.orders.filter((order) => order.status === 'CONFIRMED');
  const pending: Record<string, any>[] = [];
  for (const order of state.orders) {
    const status = order.delivery?.status;
    if (!status || !ACTIVE_DELIVERY_STATUSES.includes(status)) continue;
    pending.push({
      key: `order-${order._id}`,
      kind: 'order',
      id: order._id,
      number: order.number,
      status,
      customerName: order.contactName || '',
      phone: order.chatId,
      detail: String(order.summary || '').split('\n')[0] || '',
      createdAt: order.createdAt,
      updatedAt: order.delivery?.updatedAt || order.createdAt,
    });
  }
  for (const delivery of demoStandaloneDeliveries) {
    if (!ACTIVE_DELIVERY_STATUSES.includes(delivery.status)) continue;
    pending.push({
      key: `standalone-${delivery._id}`,
      kind: 'standalone',
      id: delivery._id,
      number: delivery.number,
      status: delivery.status,
      customerName: delivery.recipientName || '',
      phone: delivery.recipientPhone || '',
      detail: delivery.packageDescription || '',
      createdAt: delivery.createdAt || delivery.requestedAt,
      updatedAt: delivery.updatedAt || delivery.createdAt,
    });
  }
  pending.sort((left, right) =>
    String(right.updatedAt || right.createdAt).localeCompare(
      String(left.updatedAt || left.createdAt),
    ),
  );
  return {
    conversations: {
      waiting: state.chats.filter((chat) => chat.conversation.state === 'WAITING_HUMAN').length,
    },
    orders: ordersEnabled
      ? {
          awaitingReview: awaitingReview.length,
          confirmed: confirmed.length,
          toReview: [...awaitingReview]
            .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
            .slice(0, 4)
            .map(orderPreview),
          toDispatch: [...confirmed]
            .sort((left, right) =>
              String(left.scheduledFor || left.createdAt).localeCompare(
                String(right.scheduledFor || right.createdAt),
              ),
            )
            .slice(0, 4)
            .map(orderPreview),
        }
      : null,
    deliveries: deliveriesEnabled ? { active: pending.length, pending: pending.slice(0, 4) } : null,
  };
};

const demoOrderResults = (query: URLSearchParams) => {
  const { from, to, bucket } = resultsBounds(query);
  const received = new Map<string, number>();
  const completed = new Map<string, number>();
  let canceled = 0;
  for (const order of state.orders) {
    if (demoWithin(order.createdAt, from, to))
      increment(received, demoDateKey(order.createdAt, bucket));
    if (demoWithin(order.completedAt, from, to))
      increment(completed, demoDateKey(order.completedAt as string, bucket));
    if (demoWithin(order.canceledAt, from, to)) canceled++;
  }
  const daily = new Map<string, { date: string; received: number; completed: number }>();
  for (const [date, count] of received)
    daily.set(date, { date, received: count, completed: daily.get(date)?.completed || 0 });
  for (const [date, count] of completed) {
    const entry = daily.get(date) || { date, received: 0, completed: 0 };
    entry.completed = count;
    daily.set(date, entry);
  }
  return {
    received: countSum(received),
    completed: countSum(completed),
    canceled,
    awaitingReview: state.orders.filter((order) => order.status === 'AWAITING_REVIEW').length,
    confirmed: state.orders.filter((order) => order.status === 'CONFIRMED').length,
    daily: [...daily.values()].sort((left, right) => left.date.localeCompare(right.date)),
  };
};

const demoDeliveryResults = (query: URLSearchParams) => {
  const { from, to, bucket } = resultsBounds(query);
  const daily = new Map<string, number>();
  let completed = 0;
  let canceled = 0;
  let active = 0;
  for (const order of state.orders) {
    const delivery = order.delivery;
    if (delivery?.status === 'delivered') {
      const deliveredAt = delivery.deliveredAt || order.completedAt;
      if (demoWithin(deliveredAt, from, to)) {
        completed++;
        increment(daily, demoDateKey(deliveredAt as string, bucket));
      }
    }
    if (delivery?.status === 'canceled' && demoWithin(delivery.updatedAt, from, to)) canceled++;
    if (delivery && ACTIVE_DELIVERY_STATUSES.includes(delivery.status)) active++;
  }
  for (const delivery of demoStandaloneDeliveries) {
    if (delivery.status === 'delivered') {
      const deliveredAt = delivery.deliveredAt || delivery.updatedAt;
      if (demoWithin(deliveredAt, from, to)) {
        completed++;
        increment(daily, demoDateKey(deliveredAt as string, bucket));
      }
    }
    if (delivery.status === 'canceled' && demoWithin(delivery.updatedAt, from, to)) canceled++;
    if (ACTIVE_DELIVERY_STATUSES.includes(delivery.status)) active++;
  }
  return {
    completed,
    canceled,
    active,
    daily: [...daily.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([date, count]) => ({ date, completed: count })),
  };
};

const demoKnowledgeResults = () => ({
  topics: state.topics.length,
  topicsEnabled: state.topics.filter((topic) => topic.enabled).length,
  categories: state.categories.length,
});

const notificationsPayload = () => ({
  enabled: false,
  publicKey: null,
  subscriptions: 0,
  unreadCount: state.notifications.filter((item) => !item.readAt).length,
  items: [...state.notifications].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
});

const simulationSnapshot = (): SimulationSnapshot => ({
  items: [...state.simulation.items],
  state: state.simulation.state,
});

const appendSimulation = (body: string, fromMe: boolean, action: string, reason = '') => {
  if (!body.trim()) return;
  state.simulation.items = [
    ...state.simulation.items,
    { id: uid('simulation'), body, fromMe, timestamp: nowSeconds(), type: 'chat', action, reason },
  ].slice(-200);
};

const footer = () => state.settings.automaticReplyFooter;

const answerSimulation = (text: string, hasImage: boolean) => {
  const reply = cannedReply(text);
  if (reply.action === 'handoff') {
    state.simulation.state = 'WAITING_HUMAN';
    appendSimulation(
      withFooter(state.settings.handoffMessage, footer()),
      false,
      'handoff',
      reply.reason,
    );
    return { ...simulationSnapshot(), decision: reply.action, reason: reply.reason };
  }
  const message = hasImage
    ? withFooter(
        'Recebi a imagem. Na demonstração eu não analiso fotos de verdade, mas aqui registraria o que aparece e seguiria com a resposta.',
        footer(),
      )
    : withFooter(reply.message, footer());
  appendSimulation(message, false, reply.action, reply.reason);
  return { ...simulationSnapshot(), decision: reply.action, reason: reply.reason };
};

const draftMessage: Record<string, string> = {
  unavailableMessage:
    'Nosso atendimento encerrou por hoje. Deixe sua mensagem por aqui e retomamos no próximo dia útil.',
  handoffMessage:
    'Já chamei um atendente da equipe para continuar com você. Ele responde por aqui em instantes.',
  assumeMessage: 'Um atendente assumiu sua conversa e continua o atendimento por aqui.',
  closeMessage:
    'Encerramos seu atendimento. Se precisar de algo, envie uma nova mensagem que a IA retoma.',
  inactivityWarningMessage:
    'Ainda precisa de ajuda? Se não tivermos resposta, encerraremos este atendimento em alguns minutos.',
  inactivityClosingMessage:
    'Encerramos este atendimento por inatividade. Envie uma nova mensagem quando precisar.',
};

const suggestionSeed: {
  title: string;
  category: string;
  alternativeQuestions: string[];
  keywords: string[];
  answer: string;
  chatId: string;
  question: string;
}[] = [
  {
    title: 'Cuidados com pele sensível no banho',
    category: 'Atendimento',
    alternativeQuestions: [
      'Meu pet tem alergia, pode tomar banho?',
      'Usam shampoo hipoalergênico?',
    ],
    keywords: ['alergia', 'pele', 'shampoo', 'hipoalergênico'],
    answer:
      'Para pets com pele sensível usamos shampoo hipoalergênico e informamos o atendente responsável. O banho é agendado com horário exclusivo para evitar espera.',
    chatId: '5567981112222@c.us',
    question: 'Ela tem uma alergia na pele, pode tomar banho normalmente?',
  },
  {
    title: 'Vacinação em pets idosos',
    category: 'Produtos e serviços',
    alternativeQuestions: [
      'Meu gato é idoso, pode vacinar?',
      'Precisa de avaliação antes da vacina?',
    ],
    keywords: ['vacina', 'idoso', 'gato', 'avaliação'],
    answer:
      'Pets idosos precisam de avaliação veterinária antes da vacinação. Nós encaminhamos o caso para um atendente confirmar o histórico e agendar.',
    chatId: '5567987778888@c.us',
    question: 'Meu gato tem 8 anos e nunca tomou vacina, tem algum cuidado?',
  },
  {
    title: 'Prazo de entrega no mesmo dia',
    category: 'Entrega',
    alternativeQuestions: ['Consigo receber hoje?', 'Até que horas pede para chegar hoje?'],
    keywords: ['entrega', 'mesmo dia', 'hoje'],
    answer:
      'Pedidos feitos até as 15h saem para entrega no mesmo dia na região central, com previsão de chegada até as 19h.',
    chatId: '5567982223333@c.us',
    question: 'Chega hoje ainda se eu pedir agora?',
  },
];

const localDateOnly = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`;

const demoKnowledgeSuggestions = (): DemoKnowledgeSuggestion[] =>
  suggestionSeed.map(({ chatId, question, ...suggestion }) => {
    const name = chatById(chatId)?.name || 'Conversa';
    const evidence = {
      chatId,
      name,
      question,
      answer: 'Resposta enviada pela conta nessa conversa.',
    };
    return {
      ...suggestion,
      occurrences: 1,
      source: evidence,
      evidence: [evidence],
    };
  });

const knowledgeRunPayload = (run: DemoKnowledgeRun) => ({
  id: run.id,
  status: run.status,
  from: run.from,
  to: run.to,
  stats: { ...run.stats },
  progress: { ...run.progress },
  suggestions:
    run.status === 'completed'
      ? run.suggestions.filter(
          (suggestion) => !run.dismissedTitles.includes(categoryKey(suggestion.title)),
        )
      : [],
  error: run.error,
  createdAt: run.createdAt,
  startedAt: run.startedAt,
  finishedAt: run.finishedAt,
});

const completeDemoKnowledgeRun = (run: DemoKnowledgeRun) => {
  if (run.status !== 'running') return;
  const suggestions = demoKnowledgeSuggestions();
  const analyzedChats = Math.max(1, Math.min(state.chats.length, 24));
  run.status = 'completed';
  run.finishedAt = nowIso();
  run.stats = {
    ...run.stats,
    totalChats: state.chats.length,
    eligibleChats: state.chats.length,
    scannedChats: Math.min(state.chats.length, 24),
    analyzedChats,
    failedChats: 0,
    batches: 3,
    candidates: suggestions.length,
    truncated: false,
    partial: false,
  };
  run.progress = { phase: 'done', processed: 3, total: 3 };
  run.suggestions = suggestions;
  const periodLabel = `${run.from.split('-').reverse().join('/')} a ${run.to
    .split('-')
    .reverse()
    .join('/')}`;
  const count = suggestions.length;
  state.notifications = [
    {
      id: uid('notification'),
      kind: 'knowledge',
      title: count ? 'Sugestões de tópicos prontas' : 'Análise das conversas concluída',
      body: count
        ? `Analisamos ${analyzedChats} conversas entre ${periodLabel} e encontramos ${count} tópicos para revisar.`
        : `Nenhum tópico com resposta clara foi encontrado entre ${periodLabel}.`,
      chatId: '',
      link: `/?knowledge=${run.id}#knowledge`,
      readAt: null,
      createdAt: nowIso(),
    },
    ...state.notifications,
  ].slice(0, 30);
};

const routes: Route[] = [
  // Autenticação
  {
    method: 'POST',
    path: /^\/auth\/login$/,
    handler: ({ body }) => {
      if (!String(body.login || '').trim() || !String(body.password || ''))
        return fail('Informe usuário e senha.');
      return { ...state.user };
    },
  },
  { method: 'POST', path: /^\/auth\/logout$/, handler: () => ({ ok: true }) },
  { method: 'GET', path: /^\/auth\/me$/, handler: () => ({ ...state.user }) },

  // Conta
  {
    method: 'PUT',
    path: /^\/account$/,
    handler: ({ body }) => {
      const name = String(body.name || '').trim(),
        login = String(body.login || '')
          .trim()
          .toLowerCase(),
        avatar = typeof body.avatar === 'string' ? body.avatar : '';
      if (name.length < 2) return fail('Informe seu nome.', 400);
      if (!/^[a-z0-9._-]{3,40}$/.test(login))
        return fail('Use de 3 a 40 letras, números, ponto, hífen ou sublinhado no usuário.', 400);
      if (avatar && !/^data:image\/(?:png|jpeg|webp);base64,/.test(avatar))
        return fail('Envie uma imagem PNG, JPEG ou WebP.', 400);
      Object.assign(state.user, { name, login, avatar });
      return { ...state.user };
    },
  },
  {
    method: 'PUT',
    path: /^\/account\/password$/,
    handler: ({ body }) => {
      const currentPassword = String(body.currentPassword || ''),
        newPassword = String(body.newPassword || '');
      if (!currentPassword) return fail('Informe a senha atual.', 400);
      if (newPassword.length < 6)
        return fail('A nova senha precisa ter pelo menos 6 caracteres.', 400);
      if (newPassword === currentPassword)
        return fail('A nova senha precisa ser diferente da atual.', 400);
      return { ok: true };
    },
  },

  // Indicadores
  {
    method: 'GET',
    path: /^\/home$/,
    handler: () => demoHomeOverview(),
  },
  {
    method: 'GET',
    path: /^\/dashboard$/,
    handler: ({ query }) => {
      const dashboard = buildDashboard({
        from: query.get('from') || undefined,
        to: query.get('to') || nowIso(),
        all: query.get('all') === 'true',
      });
      return {
        ...dashboard,
        orders: state.settings.ordersEnabled ? demoOrderResults(query) : null,
        deliveries: state.settings.deliveryQuoteEnabled ? demoDeliveryResults(query) : null,
        knowledge: demoKnowledgeResults(),
      };
    },
  },

  // Pagamentos
  {
    method: 'GET',
    path: /^\/payments$/,
    handler: ({ query }) => {
      const filterState = query.get('state') || '';
      const search = (query.get('search') || '').trim().toLocaleLowerCase('pt-BR');
      const cursor = Math.max(0, Number(query.get('cursor') || 0) || 0);
      const filtered = state.payments
        .filter((payment) => !filterState || payment.state === filterState)
        .filter(
          (payment) =>
            !search ||
            `${payment.contactName} ${payment.orderNumber || ''} ${payment.chatId}`
              .toLocaleLowerCase('pt-BR')
              .includes(search),
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return {
        items: filtered.slice(cursor, cursor + 10),
        nextCursor: cursor + 10 < filtered.length ? cursor + 10 : null,
      };
    },
  },
  {
    method: 'POST',
    path: /^\/payments\/provider\/test$/,
    handler: () => ({
      account: { id: 'demo-account', label: 'Conta de demonstração', environment: 'test' },
    }),
  },
  {
    method: 'GET',
    path: /^\/payments\/([^/]+)$/,
    handler: ({ params }) => {
      const payment = state.payments.find((item) => item.id === params[0]);
      if (!payment) return fail('Pagamento não encontrado.', 404);
      const order = state.orders.find((item) => item._id === payment.orderId);
      return { payment, order: order || null };
    },
  },
  {
    method: 'DELETE',
    path: /^\/payments\/([^/]+)$/,
    handler: ({ params }) => {
      const payment = state.payments.find((item) => item.id === params[0]);
      if (!payment) return fail('Pagamento não encontrado.', 404);
      if (
        !['awaiting', 'rejected', 'expired'].includes(payment.state) &&
        !(payment.testEnvironment && ['paid', 'paid_manual'].includes(payment.state))
      )
        return fail(
          'Somente cobranças ainda não pagas podem ser excluídas. Pagamentos aprovados, em processamento ou em revisão permanecem no histórico.',
          409,
        );
      state.payments = state.payments.filter((item) => item.id !== payment.id);
      return { ok: true };
    },
  },
  ...[
    'recheck',
    'reissue-link',
    'resend-link',
    'resend-confirmation',
    'manual-confirm',
    'manual-reverse',
  ].map((action) => ({
    method: 'POST' as const,
    path: new RegExp(`^/payments/([^/]+)/${action}$`),
    handler: ({ params, body }: Context) => {
      const payment = state.payments.find((item) => item.id === params[0]);
      if (!payment) return fail('Pagamento não encontrado.', 404);
      const order = state.orders.find((item) => item._id === payment.orderId);
      if (action === 'recheck') {
        if (payment.state === 'awaiting') {
          payment.state = 'paid';
          payment.providerState = 'paid';
          payment.label = 'Pago';
          payment.providerLabel = 'Pago';
          payment.paidAmountCents = payment.amountCents;
          payment.paidAt = nowIso();
          payment.stateUpdatedAt = nowIso();
          payment.lastSyncedAt = nowIso();
          payment.attempts = [
            {
              providerPaymentId: uid('mp-payment'),
              status: 'approved',
              statusDetail: 'accredited',
              amountCents: payment.amountCents,
              refundedCents: 0,
              currency: 'BRL',
              methodId: 'pix',
              paymentTypeId: 'bank_transfer',
              dateCreated: nowIso(),
              dateApproved: nowIso(),
              dateLastUpdated: nowIso(),
              eligible: true,
              reviewReason: '',
            },
          ];
          payment.customerConfirmationStatus =
            state.settings.paymentCustomerNotifyEnabled &&
            state.settings.paymentApprovedMessage.trim()
              ? 'sent'
              : 'skipped';
          if (order?.origin === 'simulation' && payment.customerConfirmationStatus === 'sent') {
            const message = state.settings.paymentApprovedMessage
              .replace(/\{\{\s*numero_pedido\s*\}\}/gi, String(payment.orderNumber || ''))
              .replace(
                /\{\{\s*valor\s*\}\}/gi,
                new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
                  payment.amountCents / 100,
                ),
              );
            appendSimulation(
              withFooter(message, footer()),
              false,
              'payment-confirmed',
              'Pagamento de simulação confirmado',
            );
          }
          state.notifications.unshift({
            id: uid('notification'),
            kind: 'payment',
            title: `Pedido #${payment.orderNumber || payment.orderId.slice(-6)} pago`,
            body: `${payment.contactName} pagou pelo Mercado Pago. O pedido está liberado.`,
            chatId: payment.chatId,
            link: `/?payment=${payment.id}#payments`,
            readAt: null,
            createdAt: nowIso(),
          });
        }
        return { payment };
      }
      if (action === 'reissue-link') {
        if (payment.linkOpen || ['paid', 'paid_manual'].includes(payment.state))
          return fail('Este pagamento não pode receber um novo link.', 409);
        payment.checkoutUrl = `https://www.mercadopago.com.br/demo/${uid('link')}`;
        payment.linkOpen = true;
        payment.linkExpiresAt = new Date(
          Date.now() + state.settings.mercadoPagoLinkExpiryMinutes * 60_000,
        ).toISOString();
        payment.state = payment.providerState = 'awaiting';
        payment.label = payment.providerLabel = 'Aguardando pagamento';
        return { payment };
      }
      if (action === 'resend-link') {
        payment.linkDeliveryStatus = 'sent';
        payment.linkDeliveryError = '';
        if (order?.origin === 'simulation') {
          const message = renderOrderConfirmedMessage(
            state.settings.orderConfirmedMessage,
            payment.orderValueCents,
            payment.deliveryFeeCents,
            { deliveryFeeWaived: payment.deliveryFeeWaived, paymentLink: payment.checkoutUrl },
          );
          appendSimulation(
            withFooter(message, footer()),
            false,
            'order-confirmed',
            'Link reenviado',
          );
        }
        return { message: 'Link de demonstração reenviado.' };
      }
      if (action === 'resend-confirmation') {
        payment.customerConfirmationStatus = 'sent';
        payment.customerConfirmationError = '';
        if (order?.origin === 'simulation') {
          const message = state.settings.paymentApprovedMessage
            .replace(/\{\{\s*numero_pedido\s*\}\}/gi, String(payment.orderNumber || ''))
            .replace(
              /\{\{\s*valor\s*\}\}/gi,
              new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
                payment.amountCents / 100,
              ),
            );
          appendSimulation(
            withFooter(message, footer()),
            false,
            'payment-confirmed',
            'Confirmação reenviada',
          );
        }
        return { message: 'Confirmação de demonstração reenviada.' };
      }
      if (action === 'manual-confirm') {
        if (String(body.reason || '').trim().length < 5 || !body.acceptRisk)
          return fail('Informe o motivo e confirme o aviso de risco.', 400);
        payment.state = 'paid_manual';
        payment.label = 'Pago manualmente';
        payment.paidAt = nowIso();
        payment.paidAmountCents = payment.amountCents;
        payment.manualResolution = {
          active: true,
          reason: String(body.reason).trim(),
          createdAt: nowIso(),
          providerState: payment.providerState,
          providerVerified: true,
        };
        payment.manualAudit.push({
          action: 'manual-confirm',
          at: nowIso(),
          by: 'demo-user',
          reason: payment.manualResolution.reason,
          providerState: payment.providerState,
          providerVerified: true,
        });
        return { payment };
      }
      if (action === 'manual-reverse') {
        if (!payment.manualResolution?.active) return fail('Não há confirmação manual.', 409);
        payment.manualResolution.active = false;
        payment.state = payment.providerState === 'paid' ? 'paid' : 'awaiting';
        payment.label = payment.state === 'paid' ? 'Pago' : 'Aguardando pagamento';
        payment.manualAudit.push({
          action: 'manual-reverse',
          at: nowIso(),
          by: 'demo-user',
          reason: String(body.reason || 'Ajuste da equipe'),
          providerState: payment.providerState,
          providerVerified: false,
        });
        return { payment };
      }
      return { payment };
    },
  })),

  // Notificações
  { method: 'GET', path: /^\/notifications$/, handler: () => notificationsPayload() },
  {
    method: 'POST',
    path: /^\/notifications\/read-all$/,
    handler: () => {
      const readAt = nowIso();
      state.notifications = state.notifications.map((item) => ({
        ...item,
        readAt: item.readAt || readAt,
      }));
      return { ok: true };
    },
  },
  {
    method: 'POST',
    path: /^\/notifications\/([^/]+)\/read$/,
    handler: ({ params }) => {
      const item = state.notifications.find((notification) => notification.id === params[0]);
      if (!item) return fail('Notificação não encontrada.', 404);
      item.readAt = nowIso();
      return { ok: true };
    },
  },
  {
    method: 'DELETE',
    path: /^\/notifications$/,
    handler: () => {
      state.notifications = [];
      return { ok: true };
    },
  },
  { method: 'POST', path: /^\/notifications\/subscribe$/, handler: () => ({ ok: true }) },
  { method: 'POST', path: /^\/notifications\/unsubscribe$/, handler: () => ({ ok: true }) },
  {
    method: 'POST',
    path: /^\/notifications\/test$/,
    handler: () => ({ skipped: true, sent: 0, failed: 0, removed: 0 }),
  },

  // Configurações
  { method: 'GET', path: /^\/settings$/, handler: () => settingsPayload() },
  {
    method: 'PUT',
    path: /^\/settings$/,
    handler: ({ body }) => {
      const target = state.settings as unknown as Record<string, unknown>;
      for (const key of Object.keys(body)) {
        if (key === 'mercadoPagoAccessToken' || key === 'mercadoPagoWebhookSecret') continue;
        if (key in target) target[key] = body[key];
      }
      if (String(body.mercadoPagoAccessToken || '').trim()) {
        state.settings.mercadoPagoAccessTokenSet = true;
        state.settings.mercadoPagoAccountLabel = 'Conta de demonstração';
        state.settings.mercadoPagoEnvironment = 'test';
      }
      if (String(body.mercadoPagoWebhookSecret || '').trim())
        state.settings.mercadoPagoWebhookSecretSet = true;
      state.settings.mercadoPagoConfigured = !!(
        state.settings.mercadoPagoAccessTokenSet &&
        state.settings.mercadoPagoWebhookSecretSet &&
        state.settings.mercadoPagoWebhookUrl
      );
      if (state.settings.mercadoPagoConfigured && !state.settings.mercadoPagoConnectionId)
        state.settings.mercadoPagoConnectionId = 'demo-connection';
      return { ok: true };
    },
  },
  {
    method: 'POST',
    path: /^\/settings\/test-openrouter$/,
    handler: () => ({ text: { ok: true }, transcription: { ok: true } }),
  },
  {
    method: 'POST',
    path: /^\/settings\/generate-message$/,
    handler: ({ body }) => ({
      text: draftMessage[String(body.field)] || draftMessage.handoffMessage,
    }),
  },
  {
    method: 'POST',
    path: /^\/settings\/generate-attendant-schedule$/,
    handler: () => ({
      days: [
        {
          day: 1,
          intervals: [
            { start: '08:00', end: '12:00' },
            { start: '13:00', end: '18:00' },
          ],
        },
        {
          day: 2,
          intervals: [
            { start: '08:00', end: '12:00' },
            { start: '13:00', end: '18:00' },
          ],
        },
        {
          day: 3,
          intervals: [
            { start: '08:00', end: '12:00' },
            { start: '13:00', end: '18:00' },
          ],
        },
        {
          day: 4,
          intervals: [
            { start: '08:00', end: '12:00' },
            { start: '13:00', end: '18:00' },
          ],
        },
        {
          day: 5,
          intervals: [
            { start: '08:00', end: '12:00' },
            { start: '13:00', end: '18:00' },
          ],
        },
        { day: 6, intervals: [{ start: '08:00', end: '13:00' }] },
        { day: 0, intervals: [] },
      ],
    }),
  },
  {
    method: 'POST',
    path: /^\/settings\/improve-footer$/,
    handler: ({ body }) => {
      const current = String(body.currentText || '').trim();
      return {
        text: current
          ? `${current} · Atendimento de seg a sáb`
          : 'Pet Amigo · Atendimento de seg a sáb, 8h às 18h',
      };
    },
  },

  // WhatsApp
  { method: 'GET', path: /^\/whatsapp\/session$/, handler: () => ({ ...state.session }) },
  {
    method: 'POST',
    path: /^\/whatsapp\/connect$/,
    handler: () => {
      state.session = { ...demoSession };
      return { status: 'WORKING' };
    },
  },
  {
    method: 'POST',
    path: /^\/whatsapp\/disconnect$/,
    handler: () => {
      state.session = {
        status: 'STOPPED',
        connectedNumber: null,
        reason: null,
        lastConnectedAt: state.session.lastConnectedAt,
      };
      return { ok: true };
    },
  },
  {
    method: 'POST',
    path: /^\/whatsapp\/request-code$/,
    handler: () => ({ code: 'ATD-4821' }),
  },
  {
    method: 'GET',
    path: /^\/whatsapp\/qr$/,
    handler: () => json({ status: 'STARTING', message: 'QR ainda não disponível' }, 202),
  },

  // Conversas
  {
    method: 'GET',
    path: /^\/conversations$/,
    handler: ({ query }) => {
      const search = (query.get('search') || '').trim().toLocaleLowerCase('pt-BR');
      const filter = query.get('state') || '';
      const cursor = Math.max(0, Number(query.get('cursor') || 0) || 0);
      const items = state.chats
        .filter(
          (chat) =>
            !search ||
            [chat.chatId, chat.name, chat.pushname]
              .join(' ')
              .toLocaleLowerCase('pt-BR')
              .includes(search),
        )
        .filter((chat) => !filter || chat.conversation.state === filter)
        .sort((a, b) => (b.lastMessage?.timestamp || 0) - (a.lastMessage?.timestamp || 0));
      const page = items.slice(cursor, cursor + 20);
      return {
        items: page.map((chat) => ({
          ...chat,
          conversation: { ...chat.conversation, order: orderChatPayload(chat.chatId) },
        })),
        nextCursor: cursor + 20 < items.length ? cursor + 20 : null,
      };
    },
  },
  {
    method: 'GET',
    path: /^\/conversations\/([^/]+)\/messages$/,
    handler: ({ params, query }) => {
      const chatId = params[0];
      const messages = state.messages.get(chatId);
      if (!messages) return fail('Conversa não encontrada.', 404);
      const cursor = Math.max(0, Number(query.get('cursor') || 0) || 0);
      const end = Math.max(0, messages.length - cursor);
      const start = Math.max(0, end - 30);
      return {
        items: messages.slice(start, end),
        nextCursor: start > 0 ? cursor + 30 : null,
      };
    },
  },
  {
    method: 'POST',
    path: /^\/conversations\/([^/]+)\/send$/,
    handler: ({ params, body }) => {
      const chat = chatById(params[0]);
      const text = String(body.text || '').trim();
      if (!chat) return fail('Conversa não encontrada.', 404);
      if (!text) return fail('Escreva uma mensagem antes de enviar.');
      const message: DemoMessage = {
        id: uid('message'),
        body: text,
        fromMe: true,
        timestamp: nowSeconds(),
        type: 'chat',
      };
      const history = state.messages.get(chat.chatId) || [];
      state.messages.set(chat.chatId, [...history, message]);
      touchChat(chat, text);
      if (
        chat.conversation.state === 'AI' &&
        state.settings.manualPhoneBehavior === 'AUTO_TAKEOVER'
      ) {
        chat.conversation = { state: 'HUMAN', assignedTo: 'account' };
      }
      return { message };
    },
  },
  {
    method: 'POST',
    path: /^\/conversations\/([^/]+)\/takeover$/,
    handler: ({ params }) => {
      const chat = chatById(params[0]);
      if (!chat) return fail('Conversa não encontrada.', 404);
      chat.conversation = { state: 'HUMAN', assignedTo: 'account' };
      return { chatId: chat.chatId, state: 'HUMAN', assignedTo: 'account', noticeSent: true };
    },
  },
  {
    method: 'POST',
    path: /^\/conversations\/([^/]+)\/close$/,
    handler: ({ params }) => {
      const chat = chatById(params[0]);
      if (!chat) return fail('Conversa não encontrada.', 404);
      chat.conversation = { state: 'AI' };
      return { chatId: chat.chatId, state: 'AI', noticeSent: true };
    },
  },
  {
    method: 'POST',
    path: /^\/conversations\/([^/]+)\/suggest-reply$/,
    handler: ({ params, body }) => {
      const chat = chatById(params[0]);
      if (!chat) return fail('Conversa não encontrada.', 404);
      const messages = state.messages.get(chat.chatId) || [];
      const target = messages.find((message) => message.id === body.messageId);
      if (!target) return fail('Mensagem não encontrada.', 404);
      const reply = cannedReply(target.mediaText || target.body || '');
      return {
        text:
          reply.action === 'handoff'
            ? withFooter(state.settings.handoffMessage, footer())
            : withFooter(reply.message, footer()),
      };
    },
  },
  {
    method: 'POST',
    path: /^\/conversations\/([^/]+)\/message-content$/,
    handler: ({ params, body }) => {
      const chat = chatById(params[0]);
      if (!chat) return fail('Conversa não encontrada.', 404);
      const messages = state.messages.get(chat.chatId) || [];
      const target = messages.find((message) => message.id === body.messageId);
      if (!target) return fail('Mensagem não encontrada.', 404);
      return {
        kind: target.type === 'image' || target.type === 'audio' ? target.type : 'text',
        text: target.mediaText || target.body,
      };
    },
  },

  // Pedidos
  {
    method: 'GET',
    path: /^\/orders$/,
    handler: ({ query }) => {
      const status = query.get('status') || '';
      if (status && !['AWAITING_REVIEW', 'CONFIRMED', 'COMPLETED', 'CANCELED'].includes(status))
        return fail('Filtro inválido.', 400);
      const search = (query.get('search') || '')
        .trim()
        .replace(/^#/, '')
        .toLocaleLowerCase('pt-BR');
      const cursor = Math.max(0, Number(query.get('cursor') || 0) || 0);
      const items = state.orders
        .filter((order) => !status || order.status === status)
        .filter(
          (order) =>
            !search ||
            [
              order._id,
              order.number ? String(order.number) : '',
              order.contactName || '',
              order.chatId,
              order.summary,
              ...order.items.map((item) => item.description),
              order.address.street,
              order.address.number,
              order.address.neighborhood,
              order.address.city,
            ]
              .join(' ')
              .toLocaleLowerCase('pt-BR')
              .includes(search),
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const pageSize = 10;
      const page = items.slice(cursor, cursor + pageSize);
      return {
        items: page.map((order) => ({
          ...order,
          payment: demoPaymentSummary(demoPaymentForOrder(order._id)),
        })),
        nextCursor: cursor + pageSize < items.length ? cursor + pageSize : null,
      };
    },
  },
  {
    method: 'PATCH',
    path: /^\/orders\/([^/]+)$/,
    handler: ({ params, body }) => {
      const order = state.orders.find((item) => item._id === params[0]);
      if (!order || order.status !== 'AWAITING_REVIEW')
        return fail('Pedido não encontrado ou já revisado', 409);
      const items = Array.isArray(body.items)
        ? body.items
            .map((item: any) => ({
              description: String(item?.description || '').trim(),
              quantity: String(item?.quantity || '').trim(),
              notes: String(item?.notes || '').trim(),
            }))
            .filter((item: any) => item.description)
        : [];
      if (!items.length) return fail('Informe ao menos um item.', 400);
      const fulfillment =
        body.fulfillment === 'DELIVERY'
          ? 'DELIVERY'
          : body.fulfillment === 'PICKUP'
            ? 'PICKUP'
            : null;
      if (!fulfillment) return fail('Modalidade inválida.', 400);
      const scheduleText = String(body.scheduleText || '').trim();
      if (!scheduleText) return fail('Informe quando o cliente quer receber ou retirar.', 400);
      const address = { ...order.address, ...(body.address || {}) };
      if (
        fulfillment === 'DELIVERY' &&
        [address.street, address.number, address.neighborhood, address.city].some(
          (value) => !String(value || '').trim(),
        )
      )
        return fail('Informe rua, número, bairro e cidade para a entrega.', 400);
      order.items = items;
      order.fulfillment = fulfillment;
      order.address = address;
      if (order.scheduleText !== scheduleText) order.scheduledFor = null;
      order.scheduleText = scheduleText;
      order.notes = String(body.notes || '').trim();
      order.summary = orderSummary(order);
      return order;
    },
  },
  {
    method: 'POST',
    path: /^\/orders\/([^/]+)\/confirm$/,
    handler: ({ params, body }) => {
      const order = state.orders.find((item) => item._id === params[0]);
      if (!order || order.status !== 'AWAITING_REVIEW')
        return fail('Pedido não encontrado ou já revisado', 409);
      order.orderValueCents = Math.max(0, Number(body.orderValueCents) || 0);
      order.deliveryFeeWaived = !!body.waiveDeliveryFee && order.fulfillment === 'DELIVERY';
      order.deliveryFeeCents =
        order.fulfillment === 'DELIVERY' && !order.deliveryFeeWaived
          ? order.quote?.feeCents || 0
          : 0;
      order.totalCents = order.orderValueCents + order.deliveryFeeCents;
      if (body.paymentConfirmed && order.totalCents <= 0)
        return fail('Informe o valor do pedido antes de marcar o pagamento.', 400);
      const notify = body.notify !== false;
      const chargeCustomer = !!body.chargeCustomer;
      if (chargeCustomer && (!notify || body.paymentConfirmed))
        return fail('Escolha entre confirmar o pagamento ou cobrar pelo Mercado Pago.', 400);
      if (chargeCustomer && order.totalCents <= 0)
        return fail('Informe o valor do pedido antes de gerar a cobrança.', 400);
      if (
        chargeCustomer &&
        (!state.settings.mercadoPagoEnabled ||
          !state.settings.mercadoPagoConfigured ||
          !/\{\{\s*link_pagamento\s*\}\}/i.test(state.settings.orderConfirmedMessage))
      )
        return fail('Complete a configuração do Mercado Pago ou da mensagem ao confirmar.', 409);
      if (body.paymentConfirmed) order.paymentConfirmedAt = nowIso();
      let payment: any = null;
      if (chargeCustomer) {
        payment = {
          id: uid('payment'),
          orderId: order._id,
          orderNumber: order.number,
          chatId: order.chatId,
          contactName: order.contactName || 'Cliente da demonstração',
          amountCents: order.totalCents,
          paidAmountCents: 0,
          currency: 'BRL',
          orderValueCents: order.orderValueCents,
          deliveryFeeCents: order.deliveryFeeCents,
          deliveryFeeWaived: order.deliveryFeeWaived,
          state: 'awaiting',
          label: 'Aguardando pagamento',
          providerState: 'awaiting',
          providerLabel: 'Aguardando pagamento',
          checkoutUrl: `https://www.mercadopago.com.br/demo/${uid('link')}`,
          linkExpiresAt: new Date(
            Date.now() + state.settings.mercadoPagoLinkExpiryMinutes * 60_000,
          ).toISOString(),
          linkOpen: true,
          createdAt: nowIso(),
          stateUpdatedAt: nowIso(),
          lastSyncedAt: null,
          paidAt: null,
          linkDeliveryStatus: 'sent',
          linkDeliveryError: '',
          customerConfirmationStatus: 'pending',
          customerConfirmationAt: null,
          customerConfirmationError: '',
          manualResolution: null,
          manualAudit: [],
          attempts: [],
          links: [],
        };
        state.payments.unshift(payment);
      }
      order.status = 'CONFIRMED';
      order.confirmedAt = nowIso();
      const text = renderOrderConfirmedMessage(
        state.settings.orderConfirmedMessage,
        order.orderValueCents,
        order.deliveryFeeCents,
        {
          deliveryFeeWaived: order.deliveryFeeWaived,
          paymentLink: payment?.checkoutUrl || '',
        },
      );
      let noticeSent = true;
      if (order.origin === 'simulation') {
        if (notify) {
          if (text && state.simulation.state !== 'AI') {
            appendSimulation(
              withFooter(text, footer()),
              false,
              'order-confirmed',
              'Pedido de simulação revisado',
            );
          } else noticeSent = false;
        }
        if (state.simulation.state === 'WAITING_HUMAN') state.simulation.state = 'AI';
      } else {
        if (notify) {
          const chat = chatById(order.chatId);
          if (chat && text) {
            const history = state.messages.get(chat.chatId) || [];
            state.messages.set(chat.chatId, [
              ...history,
              {
                id: uid('message'),
                body: withFooter(text, footer()),
                fromMe: true,
                timestamp: nowSeconds(),
                type: 'chat',
              },
            ]);
            touchChat(chat, text);
          }
        }
        const orderChat = chatById(order.chatId);
        if (orderChat?.conversation.state === 'WAITING_HUMAN') {
          orderChat.conversation.state = 'AI';
          delete orderChat.conversation.handoffReason;
        }
      }
      return { order, noticeSent, payment: demoPaymentSummary(payment) };
    },
  },
  {
    method: 'POST',
    path: /^\/orders\/([^/]+)\/cancel$/,
    handler: ({ params, body }) => {
      const order = state.orders.find((item) => item._id === params[0]);
      if (!order || order.status !== 'AWAITING_REVIEW')
        return fail('Pedido não encontrado ou já revisado', 409);
      order.status = 'CANCELED';
      order.canceledAt = nowIso();
      order.cancelReason = String(body.reason || '').trim();
      const notify = body.notify !== false;
      let noticeSent = true;
      const text = renderOrderCanceledMessage(
        state.settings.orderCanceledMessage,
        order.cancelReason || '',
      );
      if (order.origin === 'simulation') {
        if (notify) {
          if (text && state.simulation.state !== 'AI') {
            appendSimulation(
              withFooter(text, footer()),
              false,
              'order-canceled',
              'Pedido de simulação revisado',
            );
          } else noticeSent = false;
        }
        if (state.simulation.state === 'WAITING_HUMAN') state.simulation.state = 'AI';
      } else {
        if (notify) {
          const chat = chatById(order.chatId);
          if (!chat || !text) noticeSent = false;
          else {
            const history = state.messages.get(chat.chatId) || [];
            state.messages.set(chat.chatId, [
              ...history,
              {
                id: uid('message'),
                body: withFooter(text, footer()),
                fromMe: true,
                timestamp: nowSeconds(),
                type: 'chat',
              },
            ]);
            touchChat(chat, text);
          }
        }
        const orderChat = chatById(order.chatId);
        if (orderChat?.conversation.state === 'WAITING_HUMAN') {
          orderChat.conversation.state = 'AI';
          delete orderChat.conversation.handoffReason;
        }
      }
      return { order, noticeSent };
    },
  },

  {
    method: 'POST',
    path: /^\/orders\/([^/]+)\/quote$/,
    handler: ({ params }) => {
      const order = state.orders.find((item) => item._id === params[0]);
      if (!order || order.fulfillment !== 'DELIVERY')
        return fail('Pedido de entrega não encontrado', 409);
      if (!state.settings.deliveryQuoteEnabled) return fail('Cotação de entrega desabilitada', 409);
      const quote = {
        provider: 'uber' as const,
        externalId: `demo-quote-${Date.now()}`,
        feeCents: 1250,
        currency: 'BRL',
        etaMinutes: 25,
        expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
        quotedAt: new Date().toISOString(),
      };
      order.quote = quote;
      return { order, quote };
    },
  },
  {
    method: 'GET',
    path: /^\/geocode$/,
    handler: ({ query }) => ({
      items: [
        {
          label: 'Rua das Acácias, 120, Centro, Campo Grande - MS',
          street: 'Rua das Acácias',
          number: '120',
          neighborhood: 'Centro',
          city: 'Campo Grande',
          state: 'MS',
          postalCode: '79000-000',
        },
      ].filter((item) =>
        item.label
          .toLocaleLowerCase('pt-BR')
          .includes((query.get('q') || '').toLocaleLowerCase('pt-BR')),
      ),
    }),
  },
  {
    method: 'POST',
    path: /^\/delivery\/quote$/,
    handler: () => ({
      quote: {
        provider: 'uber',
        externalId: `demo-quote-${Date.now()}`,
        feeCents: 1250,
        currency: 'BRL',
        etaMinutes: 25,
        expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
        quotedAt: new Date().toISOString(),
      },
    }),
  },
  {
    method: 'POST',
    path: /^\/deliveries\/([^/]+)\/cancel$/,
    handler: ({ params }) => {
      const delivery = demoStandaloneDeliveries.find((item) => item._id === params[0]);
      if (!delivery) return fail('Entrega não encontrada', 404);
      if (!['requested', 'pending', 'pickup', 'in_transit'].includes(delivery.status))
        return fail('Não há entrega ativa para cancelar', 409);
      delivery.status = 'canceled';
      delivery.updatedAt = nowIso();
      return { delivery };
    },
  },
  {
    method: 'DELETE',
    path: /^\/deliveries\/([^/]+)$/,
    handler: ({ params }) => {
      const index = demoStandaloneDeliveries.findIndex((item) => item._id === params[0]);
      if (index < 0) return fail('Entrega não encontrada', 404);
      if (!['delivered', 'canceled'].includes(demoStandaloneDeliveries[index].status))
        return fail('Cancele a entrega antes de excluir o histórico', 409);
      demoStandaloneDeliveries.splice(index, 1);
      return { ok: true };
    },
  },
  {
    method: 'POST',
    path: /^\/deliveries\/([^/]+)\/refresh$/,
    handler: ({ params }) => {
      const delivery = demoStandaloneDeliveries.find((item) => item._id === params[0]);
      if (!delivery) return fail('Entrega não encontrada', 404);
      delivery.status = 'delivered';
      delivery.deliveredAt = nowIso();
      delivery.updatedAt = nowIso();
      return { delivery };
    },
  },
  {
    method: 'POST',
    path: /^\/deliveries$/,
    handler: ({ body }) => {
      if (!state.settings.deliveryQuoteEnabled) return fail('Cotação de entrega desabilitada', 409);
      if (!body.paymentConfirmed) return fail('Confirme o pagamento antes de solicitar', 409);
      if (!String(body.recipientName || '').trim())
        return fail('Informe o nome do destinatário', 400);
      if (!String(body.packageDescription || '').trim()) return fail('Descreva o pacote', 400);
      const weight = Number(body.weightKg);
      if (!weight || weight > 20) return fail('A Uber Direct aceita até 20 kg por volume.', 400);
      const quote = {
        provider: 'uber',
        externalId: `demo-standalone-quote-${Date.now()}`,
        feeCents: 1250,
        currency: 'BRL',
        etaMinutes: 25,
        expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
        quotedAt: new Date().toISOString(),
      };
      const delivery = {
        _id: `demo-delivery-${Date.now()}`,
        number: 5000 + demoStandaloneDeliveries.length + 1,
        provider: 'uber',
        status: 'requested',
        trackingUrl: 'https://www.ubereats.com/orders/demo',
        courierName: 'Entregador Uber',
        quote,
        recipientName: String(body.recipientName || ''),
        recipientPhone: String(body.recipientPhone || ''),
        packageDescription: String(body.packageDescription || 'Pacote'),
        packageQuantity: Number(body.packageQuantity) || 1,
        weightKg: weight,
        dimensions: String(body.dimensions || ''),
        dropoffAddress: body.address || null,
        createdAt: nowIso(),
        requestedAt: nowIso(),
        updatedAt: nowIso(),
      };
      demoStandaloneDeliveries.unshift(delivery);
      return { delivery, quote };
    },
  },
  {
    method: 'GET',
    path: /^\/deliveries$/,
    handler: () => ({
      items: state.orders.filter(
        (order) =>
          order.fulfillment === 'DELIVERY' &&
          ['AWAITING_REVIEW', 'CONFIRMED', 'COMPLETED'].includes(order.status),
      ),
      standalone: demoStandaloneDeliveries,
      providers: {
        uber: {
          enabled: state.settings.deliveryQuoteEnabled,
          configured: state.settings.deliveryQuoteConfigured,
        },
        ninetyNine: { enabled: false, comingSoon: true },
      },
    }),
  },
  {
    method: 'POST',
    path: /^\/orders\/([^/]+)\/payment$/,
    handler: ({ params, body }) => {
      const order = state.orders.find((item) => item._id === params[0]);
      if (!order || order.status !== 'CONFIRMED')
        return fail('Pedido não encontrado ou ainda não confirmado', 409);
      if (demoPaymentForOrder(order._id))
        return fail(
          'Este pedido tem cobrança do Mercado Pago. Resolva o pagamento na página Pagamentos.',
          409,
        );
      order.orderValueCents = Math.max(0, Number(body.orderValueCents) || 0);
      order.deliveryFeeCents =
        order.fulfillment === 'DELIVERY' && !order.deliveryFeeWaived
          ? order.quote?.feeCents || 0
          : 0;
      order.totalCents = order.orderValueCents + order.deliveryFeeCents;
      if (order.totalCents <= 0)
        return fail('Informe o valor do pedido antes de marcar o pagamento.', 400);
      order.paymentConfirmedAt = nowIso();
      return { order };
    },
  },
  {
    method: 'POST',
    path: /^\/orders\/([^/]+)\/delivery$/,
    handler: ({ params, body }) => {
      const order = state.orders.find((item) => item._id === params[0]);
      if (!order || order.status !== 'CONFIRMED' || order.fulfillment !== 'DELIVERY')
        return fail('Pedido não encontrado ou ainda não confirmado', 409);
      if (
        !order.paymentConfirmedAt &&
        !['paid', 'paid_manual'].includes(demoPaymentForOrder(order._id)?.state)
      )
        return fail('Confirme o pagamento antes de solicitar a entrega', 409);
      if (!order.quote) return fail('Calcule a entrega antes de solicitar', 409);
      const weight = Number(body.weightKg);
      if (!weight || weight > 20) return fail('A Uber Direct aceita até 20 kg por volume.', 400);
      order.packageWeightKg = weight;
      order.delivery = {
        provider: 'uber',
        externalId: `demo-delivery-${Date.now()}`,
        status: 'requested',
        trackingUrl: 'https://www.ubereats.com/orders/demo',
        courierName: 'Entregador Uber',
        requestedAt: nowIso(),
        updatedAt: nowIso(),
      };
      return { order };
    },
  },
  {
    method: 'POST',
    path: /^\/orders\/([^/]+)\/delivery\/cancel$/,
    handler: ({ params }) => {
      const order = state.orders.find((item) => item._id === params[0]);
      if (
        !order?.delivery ||
        !['requested', 'pending', 'pickup', 'in_transit'].includes(order.delivery.status)
      )
        return fail('Não há entrega ativa para cancelar', 409);
      order.delivery.status = 'canceled';
      order.delivery.updatedAt = nowIso();
      return { order };
    },
  },
  {
    method: 'POST',
    path: /^\/orders\/([^/]+)\/delivery\/refresh$/,
    handler: ({ params }) => {
      const order = state.orders.find((item) => item._id === params[0]);
      if (!order?.delivery) return fail('Entrega não encontrada', 409);
      order.delivery.status = 'delivered';
      order.delivery.updatedAt = nowIso();
      order.delivery.deliveredAt = nowIso();
      order.status = 'COMPLETED';
      order.completedAt = nowIso();
      return { order };
    },
  },
  {
    method: 'POST',
    path: /^\/orders\/([^/]+)\/complete$/,
    handler: ({ params }) => {
      const order = state.orders.find((item) => item._id === params[0]);
      if (!order || order.status !== 'CONFIRMED')
        return fail('Pedido não encontrado ou ainda não confirmado', 409);
      const deliveryStarted =
        order.fulfillment === 'DELIVERY' &&
        !!order.delivery &&
        !['canceled'].includes(order.delivery.status);
      if (
        !deliveryStarted &&
        !order.paymentConfirmedAt &&
        !['paid', 'paid_manual'].includes(demoPaymentForOrder(order._id)?.state)
      )
        return fail('Confirme o pagamento antes de concluir o atendimento.', 409);
      order.status = 'COMPLETED';
      order.completedAt = nowIso();
      return { order };
    },
  },
  {
    method: 'DELETE',
    path: /^\/orders\/([^/]+)$/,
    handler: ({ params }) => {
      const index = state.orders.findIndex((item) => item._id === params[0]);
      if (index < 0) return fail('Pedido não encontrado', 404);
      const order = state.orders[index];
      if (order.status === 'AWAITING_REVIEW')
        return fail('Pedido ainda aguardando revisão não pode ser excluído.', 409);
      state.orders.splice(index, 1);
      return { ok: true };
    },
  },

  // Simulação local
  { method: 'GET', path: /^\/simulation$/, handler: () => simulationSnapshot() },
  {
    method: 'DELETE',
    path: /^\/simulation$/,
    handler: () => {
      state.simulation = { items: [], state: 'AI' };
      return simulationSnapshot();
    },
  },
  {
    method: 'POST',
    path: /^\/simulation$/,
    handler: ({ body }) => {
      const text = String(body.text || '').trim(),
        hasImage = !!body.imageDataUrl;
      if (state.simulation.state === 'WAITING_HUMAN')
        return fail('Assuma a simulação para continuar.', 409);
      if (!text && !hasImage) return fail('Escreva uma mensagem ou selecione uma imagem.');
      if (state.simulation.state === 'HUMAN') {
        if (hasImage) return fail('Envie imagens de teste enquanto a IA está ativa.', 409);
        appendSimulation(text, true, 'customer');
        return { ...simulationSnapshot(), decision: 'human_wait' };
      }
      appendSimulation(hasImage ? `[Imagem]${text ? ` ${text}` : ''}` : text, true, 'customer');
      return answerSimulation(text, hasImage);
    },
  },
  {
    method: 'POST',
    path: /^\/simulation\/retry$/,
    handler: () => {
      const last = state.simulation.items[state.simulation.items.length - 1];
      if (state.simulation.state !== 'AI' || last?.action !== 'customer')
        return fail('Não há mensagem pendente de resposta na simulação.', 409);
      return answerSimulation(last.body || '', !!last.imageDescription);
    },
  },
  {
    method: 'POST',
    path: /^\/simulation\/assume$/,
    handler: () => {
      if (state.simulation.state !== 'WAITING_HUMAN')
        return fail('A simulação não está aguardando atendente.', 409);
      state.simulation.state = 'HUMAN';
      appendSimulation(withFooter(state.settings.assumeMessage, footer()), false, 'assume');
      return simulationSnapshot();
    },
  },
  {
    method: 'POST',
    path: /^\/simulation\/close$/,
    handler: () => {
      if (state.simulation.state === 'AI')
        return fail('A simulação não está em atendimento humano.', 409);
      state.simulation.state = 'AI';
      appendSimulation(withFooter(state.settings.closeMessage, footer()), false, 'close');
      return simulationSnapshot();
    },
  },
  {
    method: 'POST',
    path: /^\/simulation\/attendant$/,
    handler: ({ body }) => {
      const text = String(body.text || '').trim();
      if (state.simulation.state !== 'HUMAN')
        return fail('Assuma a simulação antes de responder como atendente.', 409);
      if (!text) return fail('Escreva uma mensagem antes de enviar.');
      appendSimulation(text, false, 'attendant');
      return simulationSnapshot();
    },
  },

  // Base de conhecimento
  {
    method: 'GET',
    path: /^\/knowledge$/,
    handler: ({ query }) => {
      const search = (query.get('search') || '').trim().toLocaleLowerCase('pt-BR');
      const category = query.get('category') || '';
      const enabled = query.get('enabled');
      return state.topics
        .filter(
          (topic) =>
            !search ||
            [
              topic.title,
              topic.answer,
              topic.categories.join(' '),
              topic.alternativeQuestions.join(' '),
              topic.keywords.join(' '),
            ]
              .join(' ')
              .toLocaleLowerCase('pt-BR')
              .includes(search),
        )
        .filter((topic) => !category || topic.categories.includes(category))
        .filter((topic) => !enabled || topic.enabled === (enabled === 'true'))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 100);
    },
  },
  {
    method: 'POST',
    path: /^\/knowledge$/,
    handler: ({ body }) => {
      const title = String(body.title || '').trim();
      if (!title) return fail('Informe o título do tópico.');
      const created = nowIso();
      const topic: DemoTopic = {
        _id: uid('topic'),
        title,
        categories: strings(body.categories),
        alternativeQuestions: strings(body.alternativeQuestions),
        keywords: strings(body.keywords),
        answer: String(body.answer || ''),
        enabled: body.enabled !== false,
        source: 'manual',
        createdAt: created,
        updatedAt: created,
      };
      state.topics = [topic, ...state.topics];
      return topic;
    },
  },
  {
    method: 'PATCH',
    path: /^\/knowledge\/([^/]+)$/,
    handler: ({ params, body }) => {
      const topic = state.topics.find((item) => item._id === params[0]);
      if (!topic) return fail('Tópico não encontrado.', 404);
      if (body.title !== undefined) topic.title = String(body.title).trim();
      if (body.categories !== undefined) topic.categories = strings(body.categories);
      if (body.answer !== undefined) topic.answer = String(body.answer);
      if (body.enabled !== undefined) topic.enabled = !!body.enabled;
      if (body.alternativeQuestions !== undefined)
        topic.alternativeQuestions = strings(body.alternativeQuestions);
      if (body.keywords !== undefined) topic.keywords = strings(body.keywords);
      topic.updatedAt = nowIso();
      return topic;
    },
  },
  {
    method: 'DELETE',
    path: /^\/knowledge\/([^/]+)$/,
    handler: ({ params }) => {
      const before = state.topics.length;
      state.topics = state.topics.filter((topic) => topic._id !== params[0]);
      if (state.topics.length === before) return fail('Tópico não encontrado.', 404);
      return { ok: true };
    },
  },
  {
    method: 'POST',
    path: /^\/knowledge\/generate-draft$/,
    handler: ({ body }) => {
      const question = String(body.question || '').trim();
      const notes = String(body.notes || '').trim();
      if (!question && !notes)
        return fail('Informe a pergunta do cliente ou as informações verificadas.');
      const titleSource = (notes.split('\n')[0] || question).trim();
      const title = titleSource.charAt(0).toLocaleUpperCase('pt-BR') + titleSource.slice(1);
      return {
        title: title.slice(0, 120),
        category: state.categories[0]?.name || 'Atendimento',
        alternativeQuestions: question ? [question] : [],
        keywords: ['demonstração', 'exemplo'],
        answer: notes,
        enabled: true,
      };
    },
  },
  {
    method: 'POST',
    path: /^\/knowledge\/improve-answer$/,
    handler: ({ body }) => {
      const text = String(body.text || '').trim();
      if (!text) return fail('Informe as informações verificadas para melhorar.');
      return { text: text.charAt(0).toLocaleUpperCase('pt-BR') + text.slice(1) };
    },
  },
  {
    method: 'POST',
    path: /^\/knowledge\/suggest-from-conversations$/,
    handler: ({ body }) => {
      const from = String(body.from || '');
      const to = String(body.to || '');
      const dateOnly = /^\d{4}-\d{2}-\d{2}$/;
      if (
        !dateOnly.test(from) ||
        !dateOnly.test(to) ||
        from < '2000-01-01' ||
        from > to ||
        to > localDateOnly()
      )
        return fail('Informe um período válido, com a data inicial anterior à final.');
      const active = state.knowledgeRuns.find(
        (run) => run.status === 'queued' || run.status === 'running',
      );
      if (active) return json({ run: knowledgeRunPayload(active), existing: true }, 202);
      const run: DemoKnowledgeRun = {
        id: uid('knowledge'),
        status: 'running',
        from,
        to,
        stats: {
          totalChats: state.chats.length,
          eligibleChats: state.chats.length,
          scannedChats: 0,
          analyzedChats: 0,
          failedChats: 0,
          batches: 0,
          candidates: 0,
          truncated: false,
          partial: false,
        },
        progress: { phase: 'collecting', processed: 0, total: Math.min(state.chats.length, 24) },
        suggestions: [],
        dismissedTitles: [],
        error: '',
        createdAt: nowIso(),
        startedAt: nowIso(),
        finishedAt: null,
      };
      state.knowledgeRuns = [run, ...state.knowledgeRuns].slice(0, 10);
      setTimeout(() => {
        if (run.status === 'running') run.progress = { phase: 'analyzing', processed: 1, total: 3 };
      }, 450);
      setTimeout(() => {
        if (run.status === 'running')
          run.progress = { phase: 'consolidating', processed: 2, total: 3 };
      }, 900);
      setTimeout(() => completeDemoKnowledgeRun(run), 1400);
      return json({ run: knowledgeRunPayload(run), existing: false }, 202);
    },
  },
  {
    method: 'GET',
    path: /^\/knowledge\/suggest-from-conversations\/latest$/,
    handler: () => ({
      run: state.knowledgeRuns[0] ? knowledgeRunPayload(state.knowledgeRuns[0]) : null,
    }),
  },
  {
    method: 'GET',
    path: /^\/knowledge\/suggest-from-conversations\/([^/]+)$/,
    handler: ({ params }) => {
      const run = state.knowledgeRuns.find((item) => item.id === params[0]);
      if (!run) return fail('Análise não encontrada ou expirada.', 404);
      return { run: knowledgeRunPayload(run) };
    },
  },
  {
    method: 'POST',
    path: /^\/knowledge\/suggest-from-conversations\/([^/]+)\/dismiss$/,
    handler: ({ params, body }) => {
      const run = state.knowledgeRuns.find((item) => item.id === params[0]);
      if (!run) return fail('Análise não encontrada ou expirada.', 404);
      if (run.status !== 'completed')
        return fail('A análise ainda não está pronta para revisão.', 409);
      const key = categoryKey(String(body.title || ''));
      if (key && !run.dismissedTitles.includes(key)) run.dismissedTitles.push(key);
      return { ok: true };
    },
  },

  // Categorias
  {
    method: 'GET',
    path: /^\/categories$/,
    handler: () => [...state.categories].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
  },
  {
    method: 'POST',
    path: /^\/categories$/,
    handler: ({ body }) => {
      const name = String(body.name || '').trim();
      if (!name) return fail('Informe o nome da categoria.');
      if (state.categories.some((category) => category.normalizedName === categoryKey(name)))
        return fail('Categoria já cadastrada', 409);
      const created = nowIso();
      const category: DemoCategory = {
        _id: uid('category'),
        name,
        normalizedName: categoryKey(name),
        enabled: body.enabled !== false,
        createdAt: created,
        updatedAt: created,
      };
      state.categories = [...state.categories, category];
      return category;
    },
  },
  {
    method: 'PATCH',
    path: /^\/categories\/([^/]+)$/,
    handler: ({ params, body }) => {
      const category = state.categories.find((item) => item._id === params[0]);
      if (!category) return fail('Categoria não encontrada', 404);
      const name = String(body.name || '').trim();
      if (!name) return fail('Informe o nome da categoria.');
      const key = categoryKey(name);
      if (
        key !== category.normalizedName &&
        state.categories.some((item) => item.normalizedName === key)
      )
        return fail('Categoria já cadastrada', 409);
      const previous = category.name;
      category.name = name;
      category.normalizedName = key;
      if (body.enabled !== undefined) category.enabled = !!body.enabled;
      category.updatedAt = nowIso();
      if (previous !== name)
        state.topics = state.topics.map((topic) => ({
          ...topic,
          categories: [
            ...new Set(topic.categories.map((item) => (item === previous ? name : item))),
          ],
        }));
      return category;
    },
  },
  {
    method: 'DELETE',
    path: /^\/categories\/([^/]+)$/,
    handler: ({ params }) => {
      const category = state.categories.find((item) => item._id === params[0]);
      if (!category) return fail('Categoria não encontrada', 404);
      if (state.topics.some((topic) => topic.categories.includes(category.name)))
        return fail('Categoria em uso por tópicos. Altere esses tópicos antes de excluir.', 409);
      state.categories = state.categories.filter((item) => item._id !== category._id);
      return { ok: true };
    },
  },
];

const latencyFor = (path: string, method: string) => {
  if (path === '/auth/login') return 420;
  if (
    path === '/settings/test-openrouter' ||
    path.startsWith('/settings/generate') ||
    path === '/settings/improve-footer' ||
    path.startsWith('/knowledge/generate') ||
    path === '/knowledge/improve-answer' ||
    path === '/knowledge/suggest-from-conversations' ||
    path.endsWith('/suggest-reply') ||
    path.endsWith('/message-content') ||
    (path === '/simulation' && method === 'POST') ||
    path === '/simulation/retry'
  )
    return 900;
  if (
    path === '/conversations' ||
    path === '/knowledge' ||
    path === '/dashboard' ||
    path === '/home'
  )
    return 240;
  return 120;
};

function wait(ms: number, signal?: AbortSignal | null) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

const readBody = (init?: RequestInit): Record<string, any> => {
  const raw = init?.body;
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

async function handle(url: URL, init?: RequestInit): Promise<Response> {
  const method = (init?.method || 'GET').toUpperCase();
  const path = url.pathname.replace(/^\/api/, '');
  const body = readBody(init);
  const signal = init?.signal;

  try {
    await wait(latencyFor(path, method) + Math.round(Math.random() * 120), signal);
  } catch {
    return fail('Requisição cancelada.', 499);
  }

  for (const route of routes) {
    if (route.method !== method) continue;
    const match = route.path.exec(path);
    if (!match) continue;
    try {
      const result = await route.handler({
        params: match.slice(1).map((value) => decodeURIComponent(value)),
        query: url.searchParams,
        body,
        signal,
      });
      return result instanceof Response ? result : json(result);
    } catch (error) {
      return fail(error instanceof Error ? error.message : 'Erro na demonstração.', 500);
    }
  }
  return fail('Rota não disponível na demonstração.', 404);
}

let installed = false;

/**
 * Substitui `window.fetch` para responder `/api/*` com os dados fictícios.
 * Chamado uma única vez, antes de montar o app, apenas quando VITE_DEMO=true.
 */
export function installDemoApi() {
  if (installed) return;
  installed = true;
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const raw =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    let url: URL;
    try {
      url = new URL(raw, window.location.origin);
    } catch {
      return original(input, init);
    }
    if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/'))
      return original(input, init);
    return handle(url, init);
  };
}
