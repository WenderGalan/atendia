// Mock completo da API usado apenas no modo demonstração (VITE_DEMO=true).
// Intercepta `fetch('/api/...')` no navegador e responde no mesmo formato da API Fastify,
// mantendo o estado em memória. Nenhuma requisição sai do navegador.
//
// MANUTENÇÃO: sempre que uma rota, campo ou formato consumido pelo painel mudar
// (useAppController.ts, HomePage.vue e componentes), atualize o handler correspondente aqui.

import {
  buildDashboard,
  cannedReply,
  demoSession,
  DEMO_USER,
  initialCategories,
  initialChats,
  initialMessages,
  initialNotifications,
  initialSettings,
  initialTopics,
  withFooter,
  type DemoCategory,
  type DemoChat,
  type DemoMessage,
  type DemoNotification,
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
  notifications: clone(initialNotifications) as DemoNotification[],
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

const settingsPayload = () => ({
  ...state.settings,
  attendantTimeZone: 'America/Campo_Grande',
  aiConfigured: true,
  audioConfigured: true,
  imageConfigured: true,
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
    path: /^\/dashboard$/,
    handler: ({ query }) =>
      buildDashboard({
        from: query.get('from') || undefined,
        to: query.get('to') || nowIso(),
        all: query.get('all') === 'true',
      }),
  },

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
      for (const key of Object.keys(body)) if (key in target) target[key] = body[key];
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
      return { items: page, nextCursor: cursor + 20 < items.length ? cursor + 20 : null };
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
      const reply = cannedReply(target.body || '');
      return {
        text:
          reply.action === 'handoff'
            ? withFooter(state.settings.handoffMessage, footer())
            : withFooter(reply.message, footer()),
      };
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
    path: /^\/knowledge\/suggest-from-conversations$/,
    handler: ({ body }) => {
      const count = Math.min(100, Math.max(1, Number(body.count) || 20));
      return {
        suggestions: suggestionSeed.map(({ chatId, question, ...suggestion }) => ({
          ...suggestion,
          source: {
            chatId,
            name: chatById(chatId)?.name || 'Conversa',
            question,
            answer: 'Resposta enviada pela conta nessa conversa.',
          },
        })),
        scannedChats: Math.min(count, state.chats.length),
        failedChats: 0,
        failedBatches: 0,
      };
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
    path === '/knowledge/suggest-from-conversations' ||
    path.endsWith('/suggest-reply') ||
    (path === '/simulation' && method === 'POST') ||
    path === '/simulation/retry'
  )
    return 900;
  if (path === '/conversations' || path === '/knowledge' || path === '/dashboard') return 240;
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
