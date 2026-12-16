// Dados fictícios do modo demonstração (VITE_DEMO=true).
// Este arquivo substitui a API real: nada aqui é enviado a servidores ou ao WhatsApp.
// Ao mudar campos consumidos pelo painel em `useAppController.ts`, atualize os tipos e os
// valores abaixo para o mock continuar respondendo no formato esperado.

const NOW = Math.floor(Date.now() / 1000);
const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const isoAgo = (seconds: number) => new Date((NOW - seconds) * 1000).toISOString();

export type DemoConversationState = 'AI' | 'WAITING_HUMAN' | 'HUMAN';

export type DemoChat = {
  chatId: string;
  name: string;
  pushname: string;
  picture: string | null;
  lastMessage: { body: string; timestamp: number };
  conversation: {
    state: DemoConversationState;
    handoffReason?: string;
    assignedTo?: 'account' | 'external_phone';
  };
};

export type DemoMessage = {
  id: string;
  body: string;
  fromMe: boolean;
  timestamp: number;
  type: string;
  hasMedia?: boolean;
  action?: string;
  reason?: string;
  imageDescription?: string;
  mediaText?: string;
};

export type DemoTopic = {
  _id: string;
  title: string;
  categories: string[];
  alternativeQuestions: string[];
  keywords: string[];
  answer: string;
  enabled: boolean;
  source: 'manual' | 'additional_instructions';
  createdAt: string;
  updatedAt: string;
};

export type DemoCategory = {
  _id: string;
  name: string;
  normalizedName: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

export type DemoOrderStatus = 'AWAITING_REVIEW' | 'CONFIRMED' | 'COMPLETED' | 'CANCELED';

export type DemoOrder = {
  _id: string;
  number?: number;
  contactName?: string;
  chatId: string;
  status: DemoOrderStatus;
  origin: 'whatsapp' | 'simulation';
  items: { description: string; quantity: string; notes: string }[];
  fulfillment: 'DELIVERY' | 'PICKUP';
  address: {
    street: string;
    number: string;
    complement: string;
    neighborhood: string;
    city: string;
    state: string;
    postalCode: string;
    reference: string;
  };
  scheduleText: string;
  scheduledFor: string | null;
  notes: string;
  summary: string;
  quote?: {
    provider: 'uber';
    externalId: string;
    feeCents: number;
    currency: string;
    etaMinutes?: number;
    expiresAt?: string;
    quotedAt: string;
  } | null;
  createdAt: string;
  confirmedAt: string | null;
  completedAt: string | null;
  canceledAt: string | null;
  cancelReason: string | null;
  orderValueCents?: number;
  deliveryFeeCents?: number;
  deliveryFeeWaived?: boolean;
  totalCents?: number;
  packageWeightKg?: number | null;
  paymentConfirmedAt?: string | null;
  delivery?: {
    provider: 'uber';
    externalId: string;
    status: 'requested' | 'pending' | 'pickup' | 'in_transit' | 'delivered' | 'canceled';
    trackingUrl?: string;
    courierName?: string;
    courierVehicle?: string;
    courierPlate?: string;
    requestedAt: string;
    updatedAt: string;
    deliveredAt?: string;
  } | null;
};

export type DemoSettings = {
  simulationEnabled: boolean;
  automationEnabled: boolean;
  attendantAvailable: boolean;
  attendantScheduleEnabled: boolean;
  attendantSchedule: { day: number; intervals: { start: string; end: string }[] }[];
  unavailableMessage: string;
  historyLimit: number;
  responseDelaySeconds: number;
  temperature: number;
  reasoningEffort: string;
  additionalInstructions: string;
  automaticReplyFooter: string;
  noAnswerAction: 'HANDOFF' | 'CLARIFY_THEN_HANDOFF';
  manualPhoneBehavior: 'AUTO_TAKEOVER' | 'KEEP_AI' | 'TEMP_PAUSE';
  temporaryPauseMinutes: number;
  commandAssume: string[];
  commandClose: string[];
  handoffMessage: string;
  assumeMessage: string;
  closeMessage: string;
  inactivityHours: number;
  inactivityWarningMessage: string;
  inactivityClosingMessage: string;
  handoffNotifyEnabled: boolean;
  orderNotifyEnabled: boolean;
  orderScheduledNotifyEnabled: boolean;
  orderScheduledNotifyMinutes: number;
  knowledgeCompletedNotifyEnabled: boolean;
  knowledgeFailedNotifyEnabled: boolean;
  waitingAlertEnabled: boolean;
  waitingAlertMinutes: number;
  ordersEnabled: boolean;
  orderDeliveryEnabled: boolean;
  orderPickupEnabled: boolean;
  orderReceivedMessage: string;
  orderReceivedNotifyEnabled: boolean;
  orderConfirmedMessage: string;
  orderConfirmedNotifyEnabled: boolean;
  orderCanceledMessage: string;
  orderCanceledNotifyEnabled: boolean;
  deliveryQuoteEnabled: boolean;
  deliveryNotifyRequested: boolean;
  deliveryNotifyPickup: boolean;
  deliveryNotifyInTransit: boolean;
  deliveryNotifyDelivered: boolean;
  deliveryNotifyCanceled: boolean;
  deliveryCustomerNotifyRequested: boolean;
  deliveryCustomerNotifyPickup: boolean;
  deliveryCustomerNotifyInTransit: boolean;
  deliveryCustomerNotifyDelivered: boolean;
  deliveryCustomerNotifyCanceled: boolean;
  deliveryRequestedMessage: string;
  deliveryPickupMessage: string;
  deliveryInTransitMessage: string;
  deliveryDeliveredMessage: string;
  deliveryCanceledMessage: string;
  mercadoPagoEnabled: boolean;
  mercadoPagoAccessToken: string;
  mercadoPagoWebhookSecret: string;
  mercadoPagoAccessTokenSet: boolean;
  mercadoPagoWebhookSecretSet: boolean;
  mercadoPagoAccountLabel: string;
  mercadoPagoEnvironment: 'test' | 'production' | '';
  mercadoPagoWebhookUrl: string;
  mercadoPagoConfigured: boolean;
  mercadoPagoConnectionId: string;
  mercadoPagoWebhookVerifiedAt?: string | null;
  mercadoPagoLinkExpiryMinutes: number;
  paymentNotifyEnabled: boolean;
  paymentCustomerNotifyEnabled: boolean;
  paymentApprovedMessage: string;
  uberCustomerId: string;
  uberClientId: string;
  uberClientSecret: string;
  uberClientSecretSet: boolean;
  deliveryQuoteConfigured: boolean;
  storeAddress: {
    street: string;
    number: string;
    complement: string;
    neighborhood: string;
    city: string;
    state: string;
    postalCode: string;
    reference: string;
  };
};

export type DemoNotification = {
  id: string;
  kind: string;
  title: string;
  body: string;
  chatId: string;
  link?: string;
  readAt: string | null;
  createdAt: string;
};

export type DemoKnowledgeEvidence = {
  chatId: string;
  name: string;
  question: string;
  answer: string;
  questionMessageId?: string;
  answerMessageId?: string;
};

export type DemoKnowledgeSuggestion = {
  title: string;
  category: string;
  alternativeQuestions: string[];
  keywords: string[];
  answer: string;
  occurrences: number;
  source: DemoKnowledgeEvidence;
  evidence: DemoKnowledgeEvidence[];
};

export type DemoKnowledgeRun = {
  id: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  from: string;
  to: string;
  stats: {
    totalChats: number;
    eligibleChats: number;
    scannedChats: number;
    analyzedChats: number;
    failedChats: number;
    batches: number;
    candidates: number;
    truncated: boolean;
    partial: boolean;
  };
  progress: { phase: string; processed: number; total: number };
  suggestions: DemoKnowledgeSuggestion[];
  dismissedTitles: string[];
  error: string;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
};

export type DemoDashboard = {
  totals: { activity: number; ai: number; human: number };
  daily: { date: string; activity: number; ai: number; handoff: number; takeover: number }[];
};

export const DEMO_USER = {
  id: 'demo-atendia',
  name: 'Marina Alves',
  login: 'atendia.demo',
  avatar: '',
};

const chatCamila = '5567981112222@c.us';
const chatRafael = '5567982223333@c.us';
const chatJuliana = '5567983334444@c.us';
const chatBruno = '5567984445555@c.us';
const chatFernanda = '5567985556666@c.us';
const chatDiego = '5567986667777@c.us';
const chatPatricia = '5567987778888@c.us';
const chatLucas = '5567988889999@c.us';
const chatAline = '5567989990000@c.us';
const chatThiago = '5567980001111@c.us';

type ChatMedia = { type: 'image' | 'audio'; text: string };

type ChatLine = [fromMe: boolean, body: string, media?: ChatMedia];

type ChatDefinition = {
  chatId: string;
  name: string;
  state: DemoConversationState;
  handoffReason?: string;
  assignedTo?: 'account' | 'external_phone';
  /** Timestamp (em segundos) da última mensagem da conversa. */
  endsAt: number;
  /** Intervalo, em minutos, entre as mensagens. */
  gap: number;
  lines: ChatLine[];
};

const chatDefinitions: ChatDefinition[] = [
  {
    chatId: chatCamila,
    name: 'Camila Ribeiro',
    state: 'WAITING_HUMAN',
    handoffReason: 'Cliente pediu para falar com um atendente',
    endsAt: NOW - 4 * MINUTE,
    gap: 3,
    lines: [
      [false, 'Oi! Bom dia 😊'],
      [true, 'Bom dia! Como posso ajudar?'],
      [false, 'Quanto custa banho e tosa para uma cadela de porte médio?'],
      [true, 'Para porte médio, o banho e tosa completa fica R$ 95. O banho simples fica R$ 70.'],
      [false, 'Ela tem 14 kg, entra nesse valor?'],
      [true, 'Sim, até 20 kg é considerado porte médio. Quer agendar?'],
      [
        false,
        'Queria sábado de manhã. Mas preciso falar com uma pessoa, ela tem uma alergia na pele.',
      ],
      [true, 'Entendi. Vou chamar um atendente para cuidar desse detalhe com você.'],
      [false, 'Queria falar com uma pessoa sobre o banho da Mel, por favor.'],
    ],
  },
  {
    chatId: chatRafael,
    name: 'Rafael Souza',
    state: 'WAITING_HUMAN',
    handoffReason: 'Pedido aguardando confirmação',
    endsAt: NOW - 12 * MINUTE,
    gap: 6,
    lines: [
      [false, 'Boa tarde! Vocês têm ração hipoalergênica para cão?'],
      [true, 'Boa tarde! Temos sim, da linha veterinária. Qual o porte do cachorro?'],
      [false, 'Ele tem 22 kg e está com coceira.'],
      [true, 'Nesse caso, a ração hipoalergênica de 10,1 kg é a mais indicada. Ela está R$ 289.'],
      [false, 'Ela chega hoje se eu pedir agora?'],
      [true, 'Pedidos até 15h saem para entrega no mesmo dia na região central.'],
      [false, 'Estou na Rua das Acácias, 120.'],
      [true, 'Perfeito, está dentro da área de entrega. O frete sai R$ 12.'],
      [false, 'Tem desconto se eu levar duas?'],
      [true, 'Para duas unidades, consigo 5% de desconto em cada uma.'],
      [false, 'Fecha em quanto?'],
      [true, 'Duas unidades ficam R$ 549,10 com o frete grátis, porque passa de R$ 150.'],
      [false, 'Fechado! Pode ser no pix?'],
      [true, 'Sim! Vou gerar o pedido e envio o pix por aqui em instantes.'],
      [false, 'Beleza, obrigado!'],
      [true, 'Por nada! Assim que o pagamento cair, aviso a saída da entrega.'],
      [false, 'Vocês entregam até que horas?'],
      [true, 'Até as 19h, de segunda a sábado.'],
      [false, 'E se eu não estiver em casa?'],
      [true, 'O entregador pode deixar com o porteiro, se você autorizar por aqui.'],
      [false, 'Pode deixar com o porteiro sim.'],
      [true, 'Anotado! Vou registrar a autorização no pedido.'],
      [false, 'E a ração vence quando?'],
      [true, 'O lote atual vence em agosto do ano que vem.'],
      [false, 'Ótimo.'],
      [true, 'Qualquer dúvida sobre a transição de ração, me chama.'],
      [false, 'Ele está tomando outra, preciso misturar?'],
      [true, 'Sim, o ideal é fazer a troca gradual em 7 dias, misturando as duas.'],
      [false, 'Como assim?'],
      [
        true,
        'Nos primeiros dias, use 75% da ração antiga e 25% da nova, aumentando a nova aos poucos.',
      ],
      [false, 'Entendi, vou fazer isso.'],
      [true, 'Se ele não aceitar bem, me avisa que ajustamos.'],
      [false, 'Combinado.'],
      [true, 'Já registrei o pedido 1042 para entrega hoje.'],
      [false, 'Chega hoje ainda?'],
      [true, 'Chega sim! Sai para entrega até as 17h.'],
    ],
  },
  {
    chatId: chatJuliana,
    name: 'Juliana Prado',
    state: 'HUMAN',
    assignedTo: 'account',
    endsAt: NOW - 34 * MINUTE,
    gap: 5,
    lines: [
      [false, 'Oi! Vocês têm a coleira peitoral tamanho G?'],
      [true, 'Temos sim, em três cores. Quer que eu separe uma?'],
      [false, 'Queria ver a azul antes.'],
      [true, 'Vou encaminhar sua conversa para um atendente.'],
      [true, 'Oi, Juliana! Sou a Marina. Posso te enviar as fotos das cores aqui.'],
      [false, 'Pode sim, por favor.'],
      [true, 'São essas três: azul, verde e vermelha. A azul está R$ 89.'],
      [false, 'Gostei da azul. Consigo retirar hoje?'],
      [true, 'Consigo separar até as 15h para retirada na loja.'],
      [false, 'Vou passar aí às 16h, obrigada!'],
    ],
  },
  {
    chatId: chatBruno,
    name: 'Bruno Lima',
    state: 'AI',
    endsAt: NOW - 1 * HOUR,
    gap: 4,
    lines: [
      [false, 'Vi a promoção de ração no story. Ainda está valendo?'],
      [true, 'Está sim! A promoção vai até sábado, com 15% de desconto nas rações de 15 kg.'],
      [false, 'Serve para gato castrado?'],
      [true, 'Temos a versão para gatos castrados na mesma promoção.'],
      [false, 'Vou passar na loja amanhã.'],
      [true, 'Perfeito! Se quiser, deixo uma unidade separada no seu nome.'],
    ],
  },
  {
    chatId: chatFernanda,
    name: 'Fernanda Alves',
    state: 'AI',
    endsAt: NOW - 2 * HOUR,
    gap: 4,
    lines: [
      [false, 'Comprei uma coleira semana passada e veio com o fecho quebrado.'],
      [false, '', { type: 'image', text: 'Foto de uma coleira azul com o fecho quebrado.' }],
      [true, 'Sinto muito por isso. A troca pode ser feita em até 7 dias com a nota fiscal.'],
      [false, 'Tenho a nota aqui. Preciso levar a coleira?'],
      [true, 'Sim, traga a coleira e a nota. Se preferir, trocamos por outro modelo.'],
      [false, 'Consigo passar aí no sábado?'],
      [true, 'Consegue sim, das 8h às 13h.'],
    ],
  },
  {
    chatId: chatDiego,
    name: 'Diego Martins',
    state: 'AI',
    endsAt: NOW - 3 * HOUR,
    gap: 5,
    lines: [
      [false, '', { type: 'audio', text: 'Oi, posso pagar no crédito?' }],
      [true, 'Pode sim, em até 3x sem juros.'],
      [false, 'E no pix tem desconto?'],
      [true, 'No pix não temos desconto, mas o pagamento é confirmado na hora.'],
      [false, 'Ok, vou de pix então.'],
    ],
  },
  {
    chatId: chatPatricia,
    name: 'Patrícia Gomes',
    state: 'WAITING_HUMAN',
    handoffReason: 'Dúvida sem informação na base de conhecimento',
    endsAt: NOW - 5 * HOUR,
    gap: 6,
    lines: [
      [false, 'Boa tarde! Vocês atendem gato para vacina?'],
      [true, 'Boa tarde! Aplicamos a vacina V8 e a antirrábica com agendamento.'],
      [false, 'Meu gato tem 8 anos e nunca tomou. Tem algum cuidado?'],
      [true, 'Não tenho essa informação confirmada por aqui. Vou chamar um atendente.'],
      [false, 'Tudo bem, obrigada.'],
    ],
  },
  {
    chatId: chatLucas,
    name: 'Lucas Ferreira',
    state: 'AI',
    endsAt: NOW - 7 * HOUR,
    gap: 3,
    lines: [
      [false, 'Até que horas vocês ficam abertos hoje?'],
      [true, 'Hoje atendemos até as 18h.'],
      [false, 'E no sábado?'],
      [true, 'No sábado, das 8h às 13h.'],
    ],
  },
  {
    chatId: chatAline,
    name: 'Aline Castro',
    state: 'HUMAN',
    assignedTo: 'external_phone',
    endsAt: NOW - 9 * HOUR,
    gap: 5,
    lines: [
      [false, 'Oi! Queria fechar o banho da Nina para quinta.'],
      [true, 'Vou encaminhar sua conversa para um atendente.'],
      [true, 'Oi, Aline! Consigo quinta às 10h. Pode ser?'],
      [false, 'Pode ser às 10h.'],
      [true, 'Agendado! Qualquer mudança, me avisa por aqui.'],
      [false, 'Pode deixar, eu confirmo depois.'],
    ],
  },
  {
    chatId: chatThiago,
    name: 'Thiago Nunes',
    state: 'AI',
    endsAt: NOW - 26 * HOUR,
    gap: 4,
    lines: [
      [false, 'Bom dia! Vocês buscam o pet em casa para o banho?'],
      [true, 'Ainda não temos serviço de busca. O banho é feito na loja, com hora marcada.'],
      [false, 'Entendi. Vou levar então.'],
    ],
  },
];

const toMessages = (definition: ChatDefinition): DemoMessage[] =>
  definition.lines.map(([fromMe, body, media], index) => ({
    id: `${definition.chatId}-${index + 1}`,
    body,
    fromMe,
    timestamp: definition.endsAt - (definition.lines.length - 1 - index) * definition.gap * MINUTE,
    type: media?.type || 'chat',
    ...(media ? { hasMedia: true, mediaText: media.text } : {}),
  }));

export const initialChats: DemoChat[] = chatDefinitions.map((definition) => ({
  chatId: definition.chatId,
  name: definition.name,
  pushname: definition.name.split(' ')[0]!,
  picture: null,
  lastMessage: {
    body: definition.lines[definition.lines.length - 1]![1],
    timestamp: definition.endsAt,
  },
  conversation: {
    state: definition.state,
    ...(definition.handoffReason ? { handoffReason: definition.handoffReason } : {}),
    ...(definition.assignedTo ? { assignedTo: definition.assignedTo } : {}),
  },
}));

export const initialMessages: Record<string, DemoMessage[]> = Object.fromEntries(
  chatDefinitions.map((definition) => [definition.chatId, toMessages(definition)]),
);

export const initialOrders: DemoOrder[] = [
  {
    _id: 'demo-order-1',
    number: 101,
    origin: 'whatsapp',
    chatId: chatRafael,
    contactName: 'Rafael Souza',
    status: 'AWAITING_REVIEW',
    items: [{ description: 'Ração hipoalergênica 10,1 kg', quantity: '2', notes: '' }],
    fulfillment: 'DELIVERY',
    address: {
      street: 'Rua das Acácias',
      number: '120',
      complement: 'Apto 4',
      neighborhood: 'Centro',
      city: 'Campo Grande',
      state: 'MS',
      postalCode: '79000-000',
      reference: 'Portão azul',
    },
    scheduleText: 'hoje até as 19h',
    scheduledFor: null,
    notes: 'Cliente autorizou deixar com o porteiro.',
    summary:
      'Itens: 2x Ração hipoalergênica 10,1 kg\nEntrega: Rua das Acácias, 120, Apto 4, Centro, Campo Grande/MS, CEP 79000-000, Referência: Portão azul\nQuando: hoje até as 19h\nObservações: Cliente autorizou deixar com o porteiro.',
    quote: {
      provider: 'uber',
      externalId: 'demo-quote-1',
      feeCents: 1250,
      currency: 'BRL',
      etaMinutes: 25,
      expiresAt: new Date(Date.now() + 5 * MINUTE * 1000).toISOString(),
      quotedAt: new Date(Date.now() - 2 * MINUTE * 1000).toISOString(),
    },
    createdAt: isoAgo(4 * MINUTE),
    confirmedAt: null,
    completedAt: null,
    canceledAt: null,
    cancelReason: null,
  },
  {
    _id: 'demo-order-2',
    number: 102,
    origin: 'whatsapp',
    chatId: chatAline,
    contactName: 'Aline Prado',
    status: 'CONFIRMED',
    items: [{ description: 'Banho e tosa da Nina', quantity: '1', notes: 'Porte pequeno' }],
    fulfillment: 'PICKUP',
    address: {
      street: '',
      number: '',
      complement: '',
      neighborhood: '',
      city: '',
      state: '',
      postalCode: '',
      reference: '',
    },
    scheduleText: 'quinta às 10h',
    scheduledFor: null,
    notes: '',
    summary:
      'Itens: 1x Banho e tosa da Nina (Porte pequeno)\nRetirada na loja\nQuando: quinta às 10h',
    createdAt: isoAgo(9 * HOUR),
    confirmedAt: isoAgo(8 * HOUR),
    completedAt: null,
    canceledAt: null,
    cancelReason: null,
  },
  {
    _id: 'demo-order-3',
    number: 103,
    origin: 'whatsapp',
    chatId: chatThiago,
    contactName: 'Thiago Lima',
    status: 'CANCELED',
    items: [{ description: 'Banho do Thor', quantity: '1', notes: '' }],
    fulfillment: 'PICKUP',
    address: {
      street: '',
      number: '',
      complement: '',
      neighborhood: '',
      city: '',
      state: '',
      postalCode: '',
      reference: '',
    },
    scheduleText: 'sábado às 9h',
    scheduledFor: null,
    notes: '',
    summary: 'Itens: 1x Banho do Thor\nRetirada na loja\nQuando: sábado às 9h',
    createdAt: isoAgo(26 * HOUR),
    confirmedAt: null,
    completedAt: null,
    canceledAt: isoAgo(25 * HOUR),
    cancelReason: 'Sem estoque',
  },
  {
    _id: 'demo-order-4',
    number: 104,
    origin: 'whatsapp',
    chatId: chatCamila,
    contactName: 'Camila Rocha',
    status: 'COMPLETED',
    items: [{ description: 'Ração premium 15 kg', quantity: '1', notes: '' }],
    fulfillment: 'DELIVERY',
    address: {
      street: 'Rua das Palmeiras',
      number: '45',
      complement: '',
      neighborhood: 'Jardim',
      city: 'Campo Grande',
      state: 'MS',
      postalCode: '79000-000',
      reference: '',
    },
    scheduleText: 'ontem às 18h',
    scheduledFor: null,
    notes: '',
    summary:
      'Itens: 1x Ração premium 15 kg\nEntrega: Rua das Palmeiras, 45, Jardim, Campo Grande/MS, CEP 79000-000\nQuando: ontem às 18h',
    quote: {
      provider: 'uber',
      externalId: 'demo-quote-2',
      feeCents: 1850,
      currency: 'BRL',
      etaMinutes: 35,
      expiresAt: new Date(Date.now() - 20 * HOUR).toISOString(),
      quotedAt: new Date(Date.now() - 22 * HOUR).toISOString(),
    },
    orderValueCents: 8900,
    deliveryFeeCents: 1850,
    totalCents: 10750,
    packageWeightKg: 15,
    paymentConfirmedAt: isoAgo(23 * HOUR),
    delivery: {
      provider: 'uber',
      externalId: 'demo-delivery-2',
      status: 'delivered',
      trackingUrl: 'https://www.ubereats.com/orders/demo-delivery-2',
      courierName: 'Carlos Souza',
      courierVehicle: 'Honda CG 160',
      courierPlate: 'ABC1D23',
      requestedAt: isoAgo(22 * HOUR),
      updatedAt: isoAgo(20 * HOUR),
      deliveredAt: isoAgo(20 * HOUR),
    },
    createdAt: isoAgo(26 * HOUR),
    confirmedAt: isoAgo(24 * HOUR),
    completedAt: isoAgo(20 * HOUR),
    canceledAt: null,
    cancelReason: null,
  },
  {
    _id: 'demo-order-5',
    number: 105,
    origin: 'whatsapp',
    chatId: chatPatricia,
    contactName: 'Patrícia Nunes',
    status: 'AWAITING_REVIEW',
    items: [{ description: 'Consulta veterinária', quantity: '1', notes: '' }],
    fulfillment: 'PICKUP',
    address: {
      street: '',
      number: '',
      complement: '',
      neighborhood: '',
      city: '',
      state: '',
      postalCode: '',
      reference: '',
    },
    scheduleText: 'amanhã às 14h',
    scheduledFor: null,
    notes: '',
    summary: 'Itens: 1x Consulta veterinária\nRetirada na loja\nQuando: amanhã às 14h',
    createdAt: isoAgo(30 * MINUTE),
    confirmedAt: null,
    completedAt: null,
    canceledAt: null,
    cancelReason: null,
  },
];

export const initialCategories: DemoCategory[] = [
  'Atendimento',
  'Produtos e serviços',
  'Preços',
  'Pedidos',
  'Pagamentos',
  'Entrega',
  'Trocas e devoluções',
  'Horários',
  'Outros',
].map((name, index) => ({
  _id: `demo-category-${index + 1}`,
  name,
  normalizedName: name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR'),
  enabled: true,
  createdAt: isoAgo(20 * DAY),
  updatedAt: isoAgo(20 * DAY),
}));

const topic = (
  id: string,
  title: string,
  categories: string[],
  answer: string,
  alternativeQuestions: string[],
  keywords: string[],
  enabled = true,
): DemoTopic => ({
  _id: `demo-topic-${id}`,
  title,
  categories,
  answer,
  alternativeQuestions,
  keywords,
  enabled,
  source: 'manual',
  createdAt: isoAgo(12 * DAY),
  updatedAt: isoAgo(2 * DAY),
});

export const initialTopics: DemoTopic[] = [
  topic(
    '1',
    'Banho e tosa',
    ['Preços', 'Produtos e serviços'],
    'Banho para porte pequeno custa R$ 55 e o banho e tosa completa, R$ 95. Para porte médio (até 20 kg), o banho simples custa R$ 70 e o banho e tosa completa, R$ 95. O banho inclui secagem e perfumaria.',
    ['Quanto custa o banho?', 'Qual o preço da tosa?', 'Quanto é banho e tosa para porte médio?'],
    ['banho', 'tosa', 'preço', 'valor'],
  ),
  topic(
    '2',
    'Horário de funcionamento',
    ['Horários'],
    'Atendemos de segunda a sexta, das 8h às 18h, e no sábado, das 8h às 13h. Domingo e feriados a loja fica fechada.',
    ['Que horas vocês abrem?', 'Até que horas fica aberto?', 'Abre no sábado?'],
    ['horário', 'aberto', 'fecha', 'funcionamento'],
  ),
  topic(
    '3',
    'Entrega de ração e petiscos',
    ['Entrega'],
    'Entregamos ração, petiscos e acessórios em até 24h na região central. O frete custa R$ 12 e é grátis em compras acima de R$ 150. Pedidos feitos até as 15h saem no mesmo dia.',
    ['Vocês entregam?', 'Qual o valor do frete?', 'Quanto tempo demora a entrega?'],
    ['entrega', 'frete', 'delivery', 'entregam'],
  ),
  topic(
    '4',
    'Formas de pagamento',
    ['Pagamentos'],
    'Aceitamos Pix, cartão de débito, cartão de crédito em até 3x sem juros e dinheiro.',
    ['Aceita pix?', 'Posso parcelar?', 'Quais as formas de pagamento?'],
    ['pagamento', 'pix', 'cartão', 'parcelar'],
  ),
  topic(
    '5',
    'Trocas e devoluções',
    ['Trocas e devoluções'],
    'Aceitamos troca em até 7 dias corridos, com a nota fiscal, desde que o produto esteja lacrado e sem uso. Produtos com defeito são trocados sem custo.',
    ['Como faço para trocar?', 'Posso devolver?', 'Qual o prazo de troca?'],
    ['troca', 'devolução', 'defeito'],
  ),
  topic(
    '6',
    'Vacinação',
    ['Produtos e serviços'],
    'Aplicamos a vacina V8 e a antirrábica às terças e quintas, das 9h às 16h. É necessário agendar com antecedência e trazer a carteira de vacinação do pet.',
    ['Vocês aplicam vacina?', 'Qual o dia da vacina?', 'Precisa agendar vacina?'],
    ['vacina', 'vacinação', 'antirrábica'],
  ),
  topic(
    '7',
    'Agendamento de banho e tosa',
    ['Atendimento', 'Horários'],
    'O agendamento de banho e tosa é feito pelo WhatsApp. Informe o porte do pet e o dia desejado. Temos horários às 8h, 10h, 13h, 15h e 17h, de segunda a sábado.',
    ['Como agendo o banho?', 'Tem vaga para sábado?', 'Quais horários disponíveis?'],
    ['agendar', 'agendamento', 'horário', 'vaga'],
  ),
  topic(
    '8',
    'Leva e traz do pet',
    ['Produtos e serviços'],
    'O serviço de leva e traz está suspenso temporariamente. Por favor, traga o pet até a loja no horário agendado.',
    ['Vocês buscam o pet?', 'Tem leva e traz?'],
    ['leva e traz', 'buscar', 'transporte'],
    false,
  ),
];

export const initialSettings: DemoSettings = {
  simulationEnabled: true,
  automationEnabled: true,
  attendantAvailable: true,
  attendantScheduleEnabled: true,
  attendantSchedule: [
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
  unavailableMessage:
    'Nosso atendimento encerrou por hoje. Deixei sua mensagem registrada e retornamos no próximo dia útil.',
  historyLimit: 10,
  responseDelaySeconds: 5,
  temperature: 0.2,
  reasoningEffort: 'medium',
  additionalInstructions:
    'Somos o Pet Amigo, um pet shop de bairro. Tratamos os clientes pelo nome do pet, confirmamos horários antes de agendar e nunca informamos preço sem consultar a base de conhecimento.',
  automaticReplyFooter: 'Pet Amigo · Rua das Acácias, 120 · (67) 3333-1010',
  noAnswerAction: 'CLARIFY_THEN_HANDOFF',
  manualPhoneBehavior: 'AUTO_TAKEOVER',
  temporaryPauseMinutes: 30,
  commandAssume: ['/assumir'],
  commandClose: ['/encerrar'],
  handoffMessage: 'Vou encaminhar sua conversa para um atendente.',
  assumeMessage: 'Um atendente assumiu sua conversa.',
  closeMessage: 'Atendimento encerrado. Se precisar, envie uma nova mensagem.',
  inactivityHours: 5,
  inactivityWarningMessage:
    'Ainda precisa de ajuda? Se não houver resposta, encerraremos este atendimento.',
  inactivityClosingMessage:
    'Encerramos este atendimento por inatividade. Envie uma nova mensagem se precisar.',
  handoffNotifyEnabled: true,
  orderNotifyEnabled: true,
  orderScheduledNotifyEnabled: true,
  orderScheduledNotifyMinutes: 60,
  knowledgeCompletedNotifyEnabled: true,
  knowledgeFailedNotifyEnabled: true,
  waitingAlertEnabled: true,
  waitingAlertMinutes: 15,
  ordersEnabled: true,
  orderDeliveryEnabled: true,
  orderPickupEnabled: true,
  orderReceivedMessage:
    'Perfeito! Registrei seu pedido e enviei para um atendente confirmar. Ele responde por aqui.',
  orderReceivedNotifyEnabled: true,
  orderConfirmedMessage:
    'Seu pedido foi confirmado pelo atendente. Em breve, seguimos com os detalhes por aqui.\nPague pelo link: {{link_pagamento}}',
  orderConfirmedNotifyEnabled: true,
  orderCanceledMessage: 'Seu pedido foi cancelado. Se precisar de algo, é só chamar por aqui.',
  orderCanceledNotifyEnabled: true,
  deliveryQuoteEnabled: true,
  deliveryNotifyRequested: true,
  deliveryNotifyPickup: true,
  deliveryNotifyInTransit: true,
  deliveryNotifyDelivered: true,
  deliveryNotifyCanceled: true,
  deliveryCustomerNotifyRequested: false,
  deliveryCustomerNotifyPickup: false,
  deliveryCustomerNotifyInTransit: false,
  deliveryCustomerNotifyDelivered: false,
  deliveryCustomerNotifyCanceled: false,
  deliveryRequestedMessage:
    'Sua entrega foi solicitada e já está sendo organizada. Avisamos por aqui quando houver novidades.',
  deliveryPickupMessage:
    'O entregador {{entregador}} está a caminho da loja para coletar seu pedido. Veículo: {{veiculo}}.',
  deliveryInTransitMessage:
    'Seu pedido foi coletado e está a caminho. Entregador: {{entregador}}. Veículo: {{veiculo}}. Placa: {{placa}}.',
  deliveryDeliveredMessage: 'Sua entrega chegou! Seu pedido foi finalizado.',
  deliveryCanceledMessage:
    'A entrega foi cancelada. A equipe vai continuar o atendimento por aqui.',
  mercadoPagoEnabled: true,
  mercadoPagoAccessToken: '',
  mercadoPagoWebhookSecret: '',
  mercadoPagoAccessTokenSet: true,
  mercadoPagoWebhookSecretSet: true,
  mercadoPagoAccountLabel: 'Conta de demonstração',
  mercadoPagoEnvironment: 'test',
  mercadoPagoWebhookUrl: 'https://api.exemplo.com.br/api/webhooks/mercado-pago/demo',
  mercadoPagoConfigured: true,
  mercadoPagoConnectionId: 'demo-connection',
  mercadoPagoWebhookVerifiedAt: isoAgo(2 * HOUR),
  mercadoPagoLinkExpiryMinutes: 1440,
  paymentNotifyEnabled: true,
  paymentCustomerNotifyEnabled: true,
  paymentApprovedMessage:
    'Recebemos o pagamento do pedido #{{numero_pedido}} no valor de {{valor}}. Obrigado!',
  uberCustomerId: 'demo-customer',
  uberClientId: 'demo-client',
  uberClientSecret: '',
  uberClientSecretSet: true,
  deliveryQuoteConfigured: true,
  storeAddress: {
    street: 'Rua das Acácias',
    number: '120',
    complement: 'Loja',
    neighborhood: 'Centro',
    city: 'Campo Grande',
    state: 'MS',
    postalCode: '79000-000',
    reference: 'Loja Pet Amigo',
  },
};

export const initialNotifications: DemoNotification[] = [
  {
    id: 'demo-notification-4',
    kind: 'order-scheduled',
    title: 'Pedido programado se aproximando',
    body: 'Pedido #105 de Patrícia Nunes está programado para amanhã às 14:00 (em 45 min).',
    chatId: chatPatricia,
    link: '/#orders',
    readAt: null,
    createdAt: isoAgo(1 * MINUTE),
  },
  {
    id: 'demo-notification-0',
    kind: 'order',
    title: 'Novo pedido para confirmar',
    body: 'Cliente Rafael Souza enviou um pedido. Abra o painel para revisar.',
    chatId: chatRafael,
    readAt: null,
    createdAt: isoAgo(4 * MINUTE),
  },
  {
    id: 'demo-notification-1',
    kind: 'handoff',
    title: 'Atendimento solicitado',
    body: 'Camila Ribeiro pediu para falar com um atendente.',
    chatId: chatCamila,
    readAt: null,
    createdAt: isoAgo(6 * MINUTE),
  },
  {
    id: 'demo-notification-3',
    kind: 'waiting',
    title: 'Cliente aguardando atendimento',
    body: 'Cliente Camila Ribeiro aguarda um atendente há 16 min.',
    chatId: chatCamila,
    readAt: null,
    createdAt: isoAgo(2 * MINUTE),
  },
  {
    id: 'demo-notification-2',
    kind: 'handoff',
    title: 'Atendimento solicitado',
    body: 'Patrícia Gomes aguarda um atendente.',
    chatId: chatPatricia,
    readAt: isoAgo(20 * MINUTE),
    createdAt: isoAgo(24 * MINUTE),
  },
];

export const demoSession = {
  status: 'WORKING',
  connectedNumber: '5567988887777@c.us',
  reason: null as string | null,
  lastConnectedAt: isoAgo(3 * DAY),
};

const hash = (key: string) => {
  let value = 0;
  for (const char of key) value = (value * 31 + char.charCodeAt(0)) % 999983;
  return value;
};

const metric = (key: string, salt: string, min: number, max: number) =>
  min + (hash(key + salt) % (max - min + 1));

const metrics = (key: string) => {
  const ai = metric(key, 'ai', 2, 11),
    handoff = metric(key, 'handoff', 0, 3),
    takeover = metric(key, 'takeover', 0, 2);
  return {
    activity: ai + handoff + takeover + metric(key, 'activity', 0, 4),
    ai,
    handoff,
    takeover,
  };
};

const localKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const monthlyKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

// Espelha GET /api/dashboard: série diária no período pedido ou série mensal para "todo o período".
export function buildDashboard(query: { from?: string; to: string; all?: boolean }): DemoDashboard {
  const daily: DemoDashboard['daily'] = [];
  if (query.all) {
    const end = query.to ? new Date(query.to) : new Date();
    for (let offset = 11; offset >= 0; offset--) {
      const date = new Date(end.getFullYear(), end.getMonth() - offset, 1);
      daily.push({ date: monthlyKey(date), ...metrics(monthlyKey(date) + '#month') });
    }
  } else {
    const to = new Date(query.to);
    const from =
      query.from && Number.isFinite(new Date(query.from).getTime())
        ? new Date(query.from)
        : new Date(to.getTime() - 7 * DAY * 1000);
    const cursor = new Date(from.getFullYear(), from.getMonth(), from.getDate());
    for (let guard = 0; guard < 40 && cursor < to; guard++) {
      const key = localKey(cursor);
      daily.push({ date: key, ...metrics(key) });
      cursor.setDate(cursor.getDate() + 1);
    }
  }
  return {
    totals: daily.reduce(
      (totals, entry) => ({
        activity: totals.activity + entry.activity,
        ai: totals.ai + entry.ai,
        human: totals.human + entry.handoff + entry.takeover,
      }),
      { activity: 0, ai: 0, human: 0 },
    ),
    daily,
  };
}

export type CannedReply = {
  action: 'reply' | 'clarify' | 'handoff' | 'no_reply';
  message: string;
  reason: string;
};

// Resposta pronta da "IA" na conversa de simulação. Não há chamada à OpenRouter no modo demo.
export function cannedReply(text: string): CannedReply {
  const normalized = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR');
  const reply = (message: string): CannedReply => ({
    action: 'reply',
    message,
    reason: 'Tópico da base de conhecimento (demonstração)',
  });
  if (/atendente|humano|pessoa/.test(normalized))
    return { action: 'handoff', message: '', reason: 'Cliente pediu atendimento humano' };
  if (/preco|valor|quanto custa|quanto e/.test(normalized))
    return reply(
      'O banho para porte pequeno custa R$ 55 e o banho e tosa completa, R$ 95. Para porte médio (até 20 kg), o banho simples custa R$ 70 e o banho e tosa completa, R$ 95.',
    );
  if (/horario|aberto|funciona|fecha/.test(normalized))
    return reply(
      'Atendemos de segunda a sexta, das 8h às 18h, e no sábado, das 8h às 13h. Domingo a loja fica fechada.',
    );
  if (/entrega|frete|delivery/.test(normalized))
    return reply(
      'Entregamos em até 24h na região central. O frete custa R$ 12 e é grátis em compras acima de R$ 150.',
    );
  if (/troca|devolu|defeito/.test(normalized))
    return reply(
      'A troca pode ser feita em até 7 dias, com a nota fiscal, desde que o produto esteja lacrado. Produtos com defeito são trocados sem custo.',
    );
  if (/vacina/.test(normalized))
    return reply(
      'Aplicamos a vacina V8 e a antirrábica às terças e quintas, das 9h às 16h, com agendamento.',
    );
  if (/pix|cartao|pagamento|parcel/.test(normalized))
    return reply('Aceitamos Pix, débito, crédito em até 3x sem juros e dinheiro.');
  if (/agendar|agendamento|banho|tosa|vaga/.test(normalized))
    return reply(
      'Consigo agendar o banho e tosa por aqui. Me diga o porte do pet e o dia que você prefere.',
    );
  return {
    action: 'clarify',
    message:
      'Pode me contar um pouco mais sobre o que você precisa? Assim eu verifico a informação certa.',
    reason: 'Informação insuficiente para responder',
  };
}

export const withFooter = (message: string, footer?: string) => {
  const body = message.trim();
  const signature = footer?.trim() || '';
  return signature && !body.endsWith(signature) ? `${body}\n\n${signature}` : body;
};
