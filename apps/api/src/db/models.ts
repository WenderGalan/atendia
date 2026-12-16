// A finalidade de cada coleção, seus campos e índices estão em docs/BANCO-DE-DADOS.md.
import mongoose, { Schema } from 'mongoose';
import { storedCommands } from '../services/rules.js';
import { emptyAttendantSchedule } from '../services/attendantSchedule.js';
import {
  emptyOrderAddress,
  orderAddressSubSchema,
  deliveryQuoteSubSchema,
  orderDeliverySubSchema,
  orderDraftSubSchema,
  orderItemSubSchema,
} from '../services/orders.js';
const opts = { timestamps: true };
const userSchema = new Schema(
  {
    name: { type: String, required: true },
    login: { type: String, required: true, unique: true, lowercase: true, trim: true },
    avatar: { type: String, default: '' },
    passwordHash: { type: String, required: true },
    enabled: { type: Boolean, default: true },
    sessionHashes: { type: [String], default: [] },
    categoriesInitializedAt: Date,
  },
  opts,
);
export const User = mongoose.model('User', userSchema);
const attendantIntervalSchema = new Schema(
  { start: { type: String, required: true }, end: { type: String, required: true } },
  { _id: false },
);
const attendantDaySchema = new Schema(
  {
    day: { type: Number, required: true },
    intervals: { type: [attendantIntervalSchema], default: [] },
  },
  { _id: false },
);
const settingsSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, unique: true, ref: 'User' },
    simulationEnabled: { type: Boolean, default: false },
    automationEnabled: { type: Boolean, default: false },
    attendantAvailable: { type: Boolean, default: true },
    attendantScheduleEnabled: { type: Boolean, default: false },
    attendantSchedule: { type: [attendantDaySchema], default: emptyAttendantSchedule },
    unavailableMessage: {
      type: String,
      default: 'Nossa equipe não está disponível agora. Retornaremos assim que possível.',
    },
    historyLimit: { type: Number, default: 10, min: 1, max: 30 },
    responseDelaySeconds: { type: Number, default: 5, min: 0, max: 30 },
    temperature: { type: Number, default: 0.2, min: 0, max: 1 },
    reasoningEffort: { type: String, default: '' },
    additionalInstructions: { type: String, default: '' },
    automaticReplyFooter: { type: String, default: '' },
    noAnswerAction: {
      type: String,
      enum: ['HANDOFF', 'CLARIFY_THEN_HANDOFF'],
      default: 'CLARIFY_THEN_HANDOFF',
    },
    manualPhoneBehavior: {
      type: String,
      enum: ['AUTO_TAKEOVER', 'KEEP_AI', 'TEMP_PAUSE'],
      default: 'AUTO_TAKEOVER',
    },
    temporaryPauseMinutes: { type: Number, default: 30, min: 1, max: 1440 },
    commandAssume: { type: [String], default: ['/assumir'] },
    commandClose: { type: [String], default: ['/encerrar'] },
    handoffMessage: { type: String, default: 'Vou encaminhar sua conversa para um atendente.' },
    assumeMessage: { type: String, default: 'Um atendente assumiu sua conversa.' },
    closeMessage: {
      type: String,
      default: 'Atendimento encerrado. Se precisar, envie uma nova mensagem.',
    },
    inactivityHours: { type: Number, default: 5, min: 1, max: 168 },
    inactivityWarningMessage: {
      type: String,
      default: 'Ainda precisa de ajuda? Se não houver resposta, encerraremos este atendimento.',
    },
    inactivityClosingMessage: {
      type: String,
      default: 'Encerramos este atendimento por inatividade. Envie uma nova mensagem se precisar.',
    },
    handoffNotifyEnabled: { type: Boolean, default: true },
    orderNotifyEnabled: { type: Boolean, default: true },
    orderScheduledNotifyEnabled: { type: Boolean, default: true },
    orderScheduledNotifyMinutes: { type: Number, default: 60, min: 1, max: 1440 },
    knowledgeCompletedNotifyEnabled: { type: Boolean, default: true },
    knowledgeFailedNotifyEnabled: { type: Boolean, default: true },
    waitingAlertEnabled: { type: Boolean, default: true },
    waitingAlertMinutes: { type: Number, default: 15, min: 1, max: 1440 },
    ordersEnabled: { type: Boolean, default: false },
    orderDeliveryEnabled: { type: Boolean, default: true },
    orderPickupEnabled: { type: Boolean, default: true },
    orderSequence: { type: Number, default: 1000 },
    deliverySequence: { type: Number, default: 1000 },
    orderReceivedMessage: {
      type: String,
      default:
        'Perfeito! Registrei seu pedido e enviei para um atendente confirmar. Ele responde por aqui.',
    },
    orderReceivedNotifyEnabled: { type: Boolean, default: true },
    orderConfirmedMessage: {
      type: String,
      default:
        'Seu pedido foi confirmado pelo atendente. Em breve, seguimos com os detalhes por aqui.',
    },
    orderConfirmedNotifyEnabled: { type: Boolean, default: true },
    orderCanceledMessage: {
      type: String,
      default: 'Seu pedido foi cancelado. Se precisar de algo, é só chamar por aqui.',
    },
    orderCanceledNotifyEnabled: { type: Boolean, default: true },
    deliveryQuoteEnabled: { type: Boolean, default: false },
    uberCustomerId: { type: String, default: '' },
    uberClientId: { type: String, default: '' },
    uberClientSecret: { type: String, default: '' },
    uberTestMode: { type: Boolean, default: false },
    uberWebhookSecret: { type: String, default: '' },
    deliveryNotifyRequested: { type: Boolean, default: true },
    deliveryNotifyPickup: { type: Boolean, default: true },
    deliveryNotifyInTransit: { type: Boolean, default: true },
    deliveryNotifyDelivered: { type: Boolean, default: true },
    deliveryNotifyCanceled: { type: Boolean, default: true },
    deliveryCustomerNotifyRequested: { type: Boolean, default: false },
    deliveryCustomerNotifyPickup: { type: Boolean, default: false },
    deliveryCustomerNotifyInTransit: { type: Boolean, default: false },
    deliveryCustomerNotifyDelivered: { type: Boolean, default: false },
    deliveryCustomerNotifyCanceled: { type: Boolean, default: false },
    deliveryRequestedMessage: {
      type: String,
      default:
        'Sua entrega foi solicitada e já está sendo organizada. Avisamos por aqui quando houver novidades.',
    },
    deliveryPickupMessage: {
      type: String,
      default:
        'O entregador {{entregador}} está a caminho da loja para coletar seu pedido. Veículo: {{veiculo}}.',
    },
    deliveryInTransitMessage: {
      type: String,
      default:
        'Seu pedido foi coletado e está a caminho. Entregador: {{entregador}}. Veículo: {{veiculo}}. Placa: {{placa}}.',
    },
    deliveryDeliveredMessage: {
      type: String,
      default: 'Sua entrega chegou! Seu pedido foi finalizado.',
    },
    deliveryCanceledMessage: {
      type: String,
      default: 'A entrega foi cancelada. A equipe vai continuar o atendimento por aqui.',
    },
    mercadoPagoEnabled: { type: Boolean, default: false },
    mercadoPagoConnectionId: { type: Schema.Types.ObjectId, ref: 'MercadoPagoConnection' },
    mercadoPagoLinkExpiryMinutes: { type: Number, default: 1440, min: 15, max: 10080 },
    paymentNotifyEnabled: { type: Boolean, default: true },
    paymentCustomerNotifyEnabled: { type: Boolean, default: true },
    paymentApprovedMessage: {
      type: String,
      default:
        'Recebemos o pagamento do pedido #{{numero_pedido}} no valor de {{valor}}. Obrigado!',
    },
    storeAddress: { type: orderAddressSubSchema, default: () => emptyOrderAddress() },
  },
  opts,
);
export const Settings = mongoose.model('Settings', settingsSchema);
const sessionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, unique: true, ref: 'User' },
    wahaSessionName: { type: String, required: true, unique: true },
    status: { type: String, default: 'STOPPED' },
    connectedNumber: String,
    lastConnectedAt: Date,
  },
  opts,
);
export const WhatsappSession = mongoose.model(
  'WhatsappSession',
  sessionSchema,
  'whatsapp_sessions',
);
const conversationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    chatId: { type: String, required: true },
    contactId: String,
    contactName: String,
    state: { type: String, enum: ['AI', 'WAITING_HUMAN', 'HUMAN'], default: 'AI' },
    assignedTo: String,
    handoffReason: String,
    lastIncomingMessageId: String,
    lastHandledMessageId: String,
    lastAgentMessageAt: Date,
    warningDueAt: Date,
    closeDueAt: Date,
    attendantWaitingSince: Date,
    attendantAlertedAt: Date,
    inactivityStage: {
      type: String,
      enum: ['none', 'waiting_warning', 'waiting_close'],
      default: 'none',
    },
    temporaryPauseUntil: Date,
    conversationVersion: { type: Number, default: 0 },
    metricsCycleId: String,
    closedAt: Date,
    closedReason: String,
    clarificationCount: { type: Number, default: 0 },
    recentEventIds: { type: [String], default: [] },
    pendingMessageIds: { type: [String], default: [] },
    imageDescriptions: {
      type: [new Schema({ messageId: String, description: String }, { _id: false })],
      default: [],
    },
    audioTranscriptions: {
      type: [new Schema({ messageId: String, text: String }, { _id: false })],
      default: [],
    },
    recentOutboundIds: { type: [String], default: [] },
    outboundPendingUntil: Date,
    sendLeaseUntil: Date,
    orderDraft: { type: orderDraftSubSchema, default: undefined },
  },
  opts,
);
conversationSchema.index({ userId: 1, chatId: 1 }, { unique: true });
conversationSchema.index({ userId: 1, state: 1, updatedAt: -1 });
conversationSchema.index({ userId: 1, state: 1, attendantWaitingSince: 1 });
export const Conversation = mongoose.model('Conversation', conversationSchema);
const analyticsEventSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation' },
    cycleId: { type: String, required: true },
    eventKey: { type: String, required: true },
    kind: {
      type: String,
      enum: ['activity', 'ai_reply', 'handoff', 'human_takeover'],
      required: true,
    },
    occurredAt: { type: Date, required: true },
  },
  { versionKey: false },
);
analyticsEventSchema.index({ userId: 1, eventKey: 1 }, { unique: true });
analyticsEventSchema.index({ userId: 1, occurredAt: 1 });
export const AnalyticsEvent = mongoose.model(
  'AnalyticsEvent',
  analyticsEventSchema,
  'analytics_events',
);
const simulationMessageSchema = new Schema(
  {
    id: { type: String, required: true },
    body: { type: String, required: true },
    fromMe: { type: Boolean, required: true },
    timestamp: { type: Number, required: true },
    action: String,
    reason: String,
    imageDescription: String,
  },
  { _id: false },
);
const simulationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, unique: true, ref: 'User' },
    messages: { type: [simulationMessageSchema], default: [] },
    clarificationCount: { type: Number, default: 0 },
    state: { type: String, enum: ['AI', 'WAITING_HUMAN', 'HUMAN'], default: 'AI' },
    orderDraft: { type: orderDraftSubSchema, default: undefined },
  },
  opts,
);
export const Simulation = mongoose.model('Simulation', simulationSchema, 'simulations');
const topicSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    source: { type: String, enum: ['manual', 'additional_instructions'], default: 'manual' },
    title: { type: String, required: true },
    categories: { type: [String], default: [] },
    alternativeQuestions: { type: [String], default: [] },
    keywords: { type: [String], default: [] },
    answer: { type: String, required: true },
    enabled: { type: Boolean, default: true },
  },
  opts,
);
topicSchema.index({ userId: 1, enabled: 1, categories: 1 });
topicSchema.index({ userId: 1, updatedAt: -1 });
topicSchema.index(
  { userId: 1, source: 1 },
  { unique: true, partialFilterExpression: { source: 'additional_instructions' } },
);
export const KnowledgeTopic = mongoose.model('KnowledgeTopic', topicSchema, 'knowledge_topics');
const categorySchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    name: { type: String, required: true },
    normalizedName: { type: String, required: true },
    enabled: { type: Boolean, default: true },
  },
  opts,
);
categorySchema.index({ userId: 1, normalizedName: 1 }, { unique: true });
export const KnowledgeCategory = mongoose.model(
  'KnowledgeCategory',
  categorySchema,
  'knowledge_categories',
);
const orderSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    // Pedidos de simulação não têm uma conversa real associada.
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation' },
    chatId: { type: String, required: true },
    contactName: { type: String, default: '' },
    draftId: { type: String, required: true },
    origin: {
      type: String,
      enum: ['whatsapp', 'simulation'],
      default: 'whatsapp',
    },
    status: {
      type: String,
      enum: ['AWAITING_REVIEW', 'CONFIRMED', 'COMPLETED', 'CANCELED'],
      default: 'AWAITING_REVIEW',
    },
    items: { type: [orderItemSubSchema], default: [] },
    fulfillment: {
      type: String,
      enum: ['DELIVERY', 'PICKUP'],
      required: true,
    },
    address: { type: orderAddressSubSchema, default: () => emptyOrderAddress() },
    scheduleText: { type: String, default: '' },
    scheduledFor: Date,
    scheduledAlertedFor: Date,
    notes: { type: String, default: '' },
    number: { type: Number },
    summary: { type: String, required: true },
    quote: { type: deliveryQuoteSubSchema, default: undefined },
    delivery: { type: orderDeliverySubSchema, default: undefined },
    orderValueCents: { type: Number, default: 0, min: 0 },
    deliveryFeeCents: { type: Number, default: 0, min: 0 },
    deliveryFeeWaived: { type: Boolean, default: false },
    totalCents: { type: Number, default: 0, min: 0 },
    packageWeightKg: { type: Number, min: 0, max: 20 },
    paymentConfirmedAt: Date,
    confirmationLockToken: { type: String, default: '' },
    confirmationLockedUntil: Date,
    confirmedAt: Date,
    completedAt: Date,
    canceledAt: Date,
    cancelReason: { type: String, default: '' },
  },
  opts,
);
orderSchema.index({ userId: 1, status: 1, createdAt: -1 });
orderSchema.index({ userId: 1, status: 1, scheduledFor: 1 });
orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index({ userId: 1, chatId: 1, createdAt: -1 });
orderSchema.index({ userId: 1, completedAt: -1 });
orderSchema.index({ userId: 1, canceledAt: -1 });
orderSchema.index({ userId: 1, 'delivery.status': 1, completedAt: -1 });
orderSchema.index({ 'delivery.externalId': 1 }, { sparse: true });
orderSchema.index({ userId: 1, draftId: 1 }, { unique: true });
export const Order = mongoose.model('Order', orderSchema, 'orders');

const mercadoPagoConnectionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    accountId: { type: String, required: true },
    accountLabel: { type: String, default: '' },
    environment: { type: String, enum: ['test', 'production'], default: 'production' },
    accessToken: { type: String, required: true },
    webhookSecret: { type: String, default: '' },
    validatedAt: { type: Date, default: Date.now },
    webhookVerifiedAt: Date,
  },
  opts,
);
mercadoPagoConnectionSchema.index({ userId: 1, createdAt: -1 });
export const MercadoPagoConnection = mongoose.model(
  'MercadoPagoConnection',
  mercadoPagoConnectionSchema,
  'mercado_pago_connections',
);

const paymentLinkSchema = new Schema(
  {
    id: { type: String, required: true },
    preferenceId: { type: String, required: true },
    checkoutUrl: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    createdAt: { type: Date, default: Date.now },
    closedAt: Date,
    closeReason: { type: String, default: '' },
  },
  { _id: false },
);
const paymentAttemptSchema = new Schema(
  {
    providerPaymentId: { type: String, required: true },
    status: { type: String, default: '' },
    statusDetail: { type: String, default: '' },
    amountCents: { type: Number, default: 0 },
    refundedCents: { type: Number, default: 0 },
    currency: { type: String, default: 'BRL' },
    methodId: { type: String, default: '' },
    paymentTypeId: { type: String, default: '' },
    dateCreated: { type: String, default: '' },
    dateApproved: { type: String, default: '' },
    dateLastUpdated: { type: String, default: '' },
    eligible: { type: Boolean, default: true },
    reviewReason: { type: String, default: '' },
  },
  { _id: false },
);
const paymentManualResolutionSchema = new Schema(
  {
    active: { type: Boolean, default: false },
    reason: { type: String, default: '' },
    createdAt: Date,
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    providerState: { type: String, default: '' },
    providerVerified: { type: Boolean, default: false },
    reversedAt: Date,
    reversedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reverseReason: { type: String, default: '' },
  },
  { _id: false },
);
const paymentAuditSchema = new Schema(
  {
    action: { type: String, enum: ['manual-confirm', 'manual-reverse'], required: true },
    at: { type: Date, required: true },
    by: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    reason: { type: String, default: '' },
    providerState: { type: String, default: '' },
    providerVerified: { type: Boolean, default: false },
  },
  { _id: false },
);
const paymentSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    orderId: { type: Schema.Types.ObjectId, required: true, ref: 'Order' },
    orderNumber: Number,
    chatId: { type: String, default: '' },
    contactName: { type: String, default: '' },
    connectionId: { type: Schema.Types.ObjectId, required: true, ref: 'MercadoPagoConnection' },
    currency: { type: String, default: 'BRL' },
    orderValueCents: { type: Number, default: 0, min: 0 },
    deliveryFeeCents: { type: Number, default: 0, min: 0 },
    deliveryFeeWaived: { type: Boolean, default: false },
    amountCents: { type: Number, required: true, min: 0 },
    state: { type: String, default: 'awaiting' },
    providerState: { type: String, default: 'awaiting' },
    links: { type: [paymentLinkSchema], default: [] },
    attempts: { type: [paymentAttemptSchema], default: [] },
    paidAmountCents: { type: Number, default: 0 },
    paidAt: Date,
    stateUpdatedAt: { type: Date, default: Date.now },
    lastSyncedAt: Date,
    syncLockedUntil: Date,
    linkDeliveryStatus: {
      type: String,
      enum: ['pending', 'sending', 'sent', 'failed', 'skipped'],
      default: 'pending',
    },
    linkDeliveryError: { type: String, default: '' },
    linkDeliveryAt: Date,
    customerConfirmationStatus: {
      type: String,
      enum: ['pending', 'sending', 'sent', 'failed', 'skipped'],
      default: 'pending',
    },
    customerConfirmationError: { type: String, default: '' },
    customerConfirmationAt: Date,
    manualResolution: { type: paymentManualResolutionSchema, default: () => ({}) },
    manualAudit: { type: [paymentAuditSchema], default: [] },
  },
  opts,
);
paymentSchema.index({ userId: 1, orderId: 1 }, { unique: true });
paymentSchema.index({ userId: 1, createdAt: -1 });
paymentSchema.index({ userId: 1, state: 1, createdAt: -1 });
export const Payment = mongoose.model('Payment', paymentSchema, 'payments');

const paymentEventSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    connectionId: { type: Schema.Types.ObjectId, required: true, ref: 'MercadoPagoConnection' },
    providerPaymentId: { type: String, required: true },
    status: { type: String, enum: ['pending', 'processing', 'done', 'failed'], default: 'pending' },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: Date.now },
    lockedUntil: Date,
    lastError: { type: String, default: '' },
  },
  opts,
);
paymentEventSchema.index({ connectionId: 1, providerPaymentId: 1 }, { unique: true });
paymentEventSchema.index({ status: 1, nextAttemptAt: 1 });
paymentEventSchema.index({ userId: 1, createdAt: -1 });
export const PaymentEvent = mongoose.model('PaymentEvent', paymentEventSchema, 'payment_events');

const customerAddressSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    chatId: { type: String, required: true },
    address: { type: orderAddressSubSchema, default: () => emptyOrderAddress() },
  },
  opts,
);
customerAddressSchema.index({ userId: 1, chatId: 1 }, { unique: true });
const standaloneDeliverySchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    provider: { type: String, enum: ['uber'], default: 'uber' },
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
    quote: { type: deliveryQuoteSubSchema, required: true },
    pickupAddress: { type: orderAddressSubSchema, required: true },
    dropoffAddress: { type: orderAddressSubSchema, required: true },
    recipientName: { type: String, default: '' },
    recipientPhone: { type: String, default: '' },
    number: { type: Number },
    packageDescription: { type: String, required: true },
    packageQuantity: { type: Number, default: 1, min: 1 },
    weightKg: { type: Number, required: true, min: 0.1, max: 20 },
    dimensions: { type: String, default: '' },
    paymentConfirmedAt: { type: Date, required: true },
    requestedAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
    deliveredAt: String,
  },
  opts,
);
standaloneDeliverySchema.index({ userId: 1, createdAt: -1 });
standaloneDeliverySchema.index({ status: 1, updatedAt: -1 });
standaloneDeliverySchema.index({ userId: 1, status: 1, deliveredAt: -1 });
standaloneDeliverySchema.index({ userId: 1, status: 1, updatedAt: -1 });
standaloneDeliverySchema.index({ externalId: 1 });
export const StandaloneDelivery = mongoose.model(
  'StandaloneDelivery',
  standaloneDeliverySchema,
  'deliveries',
);
export const CustomerAddress = mongoose.model(
  'CustomerAddress',
  customerAddressSchema,
  'customer_addresses',
);
const jobSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    conversationId: { type: Schema.Types.ObjectId, required: true, ref: 'Conversation' },
    kind: {
      type: String,
      enum: ['debounce_reply', 'inactivity_warning', 'inactivity_close'],
      required: true,
    },
    dueAt: { type: Date, required: true },
    status: {
      type: String,
      enum: ['pending', 'processing', 'done', 'failed', 'cancelled'],
      default: 'pending',
    },
    attempts: { type: Number, default: 0 },
    dedupeKey: { type: String, required: true, unique: true },
    payload: { type: Schema.Types.Mixed, default: {} },
    lockedAt: Date,
  },
  opts,
);
jobSchema.index({ status: 1, dueAt: 1 });
jobSchema.index({ userId: 1, conversationId: 1, status: 1 });
export const AutomationJob = mongoose.model('AutomationJob', jobSchema, 'automation_jobs');
const pushSubscriptionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    endpoint: { type: String, required: true },
    expirationTime: { type: Number, default: null },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
  },
  opts,
);
pushSubscriptionSchema.index({ userId: 1, endpoint: 1 }, { unique: true });
export const PushSubscription = mongoose.model(
  'PushSubscription',
  pushSubscriptionSchema,
  'push_subscriptions',
);
const notificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    kind: { type: String, default: 'handoff' },
    title: { type: String, required: true },
    body: { type: String, default: '' },
    chatId: { type: String, default: '' },
    link: { type: String, default: '' },
    readAt: { type: Date, default: null },
    dedupeKey: { type: String },
  },
  opts,
);
notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, readAt: 1 });
notificationSchema.index({ userId: 1, dedupeKey: 1 }, { unique: true, sparse: true });
export const UserNotification = mongoose.model(
  'UserNotification',
  notificationSchema,
  'notifications',
);
const knowledgeSuggestionRunSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    status: {
      type: String,
      enum: ['queued', 'running', 'completed', 'failed'],
      default: 'queued',
    },
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    stats: { type: Schema.Types.Mixed, default: {} },
    progress: { type: Schema.Types.Mixed, default: {} },
    suggestions: { type: [Schema.Types.Mixed], default: [] },
    dismissedTitles: { type: [String], default: [] },
    error: { type: String, default: '' },
    startedAt: Date,
    finishedAt: Date,
    heartbeatAt: Date,
    expiresAt: Date,
    activeKey: String,
  },
  opts,
);
knowledgeSuggestionRunSchema.index({ status: 1, createdAt: 1 });
knowledgeSuggestionRunSchema.index({ userId: 1, createdAt: -1 });
knowledgeSuggestionRunSchema.index({ activeKey: 1 }, { unique: true, sparse: true });
knowledgeSuggestionRunSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const KnowledgeSuggestionRun = mongoose.model(
  'KnowledgeSuggestionRun',
  knowledgeSuggestionRunSchema,
  'knowledge_suggestion_runs',
);
export const userSettings = async (userId: string) =>
  Settings.findOneAndUpdate({ userId }, { $setOnInsert: { userId } }, { upsert: true, new: true });
export async function migrateLegacyCommands() {
  const collection = Settings.collection;
  const rows = await collection
    .find({ $or: [{ commandAssume: { $type: 'string' } }, { commandClose: { $type: 'string' } }] })
    .toArray();
  for (const row of rows) {
    const changes: Record<string, string[]> = {};
    if (typeof row.commandAssume === 'string')
      changes.commandAssume = storedCommands(row.commandAssume, '/assumir');
    if (typeof row.commandClose === 'string')
      changes.commandClose = storedCommands(row.commandClose, '/encerrar');
    await collection.updateOne({ _id: row._id }, { $set: changes });
  }
  return rows.length;
}
export const userSession = async (userId: string) =>
  WhatsappSession.findOneAndUpdate(
    { userId },
    { $setOnInsert: { userId, wahaSessionName: `user_${userId}` } },
    { upsert: true, new: true },
  );

export { mongoose };
