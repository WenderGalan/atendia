import { Payment } from '../db/models.js';
import {
  createNotificationOnce,
  notificationEnabled,
  sendNotificationToUser,
} from './notifications.js';
import { emit } from './engine.js';
import {
  createMercadoPagoPreference,
  type MercadoPagoConnectionLike,
  type MercadoPagoPaymentResource,
} from '../integrations/mercadoPago.js';

export const PAYMENT_STATES = [
  'awaiting',
  'processing',
  'paid',
  'paid_manual',
  'rejected',
  'expired',
  'refunded',
  'partially_refunded',
  'charged_back',
  'review',
] as const;

export type PaymentState = (typeof PAYMENT_STATES)[number];

const labels: Record<PaymentState, string> = {
  awaiting: 'Aguardando pagamento',
  processing: 'Em processamento',
  paid: 'Pago',
  paid_manual: 'Pago manualmente',
  rejected: 'Não aprovado',
  expired: 'Link expirado',
  refunded: 'Estornado',
  partially_refunded: 'Parcialmente estornado',
  charged_back: 'Contestado',
  review: 'Requer revisão',
};

export function paymentStateLabel(state: string) {
  return labels[state as PaymentState] || 'Aguardando pagamento';
}

export function paymentIsSettled(state: string | null | undefined) {
  return state === 'paid' || state === 'paid_manual';
}

export function paymentCanBeDeleted(state: string | null | undefined, testEnvironment = false) {
  const value = String(state || '');
  return (
    ['awaiting', 'rejected', 'expired'].includes(value) ||
    (testEnvironment && ['paid', 'paid_manual'].includes(value))
  );
}

export function isPaymentReviewState(state: string) {
  return ['review', 'charged_back', 'refunded', 'partially_refunded'].includes(state);
}

export function centsFromProvider(value: unknown) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return 0;
  return Math.round(amount * 100);
}

export type NormalizedPaymentAttempt = {
  providerPaymentId: string;
  status: string;
  statusDetail: string;
  amountCents: number;
  refundedCents: number;
  currency: string;
  methodId: string;
  paymentTypeId: string;
  dateCreated: string;
  dateApproved: string;
  dateLastUpdated: string;
  eligible: boolean;
  reviewReason: string;
};

export function normalizeMercadoPagoPayment(
  resource: MercadoPagoPaymentResource,
): NormalizedPaymentAttempt {
  const status = String(resource.status || '').toLowerCase();
  const amountCents = centsFromProvider(resource.transaction_amount);
  const refunded =
    status === 'refunded'
      ? amountCents
      : Math.min(amountCents, centsFromProvider(resource.transaction_amount_refunded));
  return {
    providerPaymentId: String(resource.id || ''),
    status,
    statusDetail: String(resource.status_detail || ''),
    amountCents,
    refundedCents: refunded,
    currency: String(resource.currency_id || ''),
    methodId: String(resource.payment_method_id || ''),
    paymentTypeId: String(resource.payment_type_id || ''),
    dateCreated: String(resource.date_created || ''),
    dateApproved: String(resource.date_approved || ''),
    dateLastUpdated: String(resource.date_last_updated || ''),
    eligible: true,
    reviewReason: '',
  };
}

type AttemptLike = Partial<NormalizedPaymentAttempt> & { providerPaymentId?: string };

function attemptTime(attempt: AttemptLike) {
  const value = Date.parse(String(attempt.dateLastUpdated || attempt.dateCreated || ''));
  return Number.isFinite(value) ? value : 0;
}

export function derivePaymentState(
  attempts: AttemptLike[],
  expectedCents: number,
  expectedCurrency = 'BRL',
): { state: PaymentState; paidAmountCents: number; paidAt: string | null } {
  const rows = [...(attempts || [])];
  const reviewed = rows.some((attempt) => attempt.eligible === false);
  const approved = rows.filter((attempt) =>
    ['approved', 'refunded'].includes(String(attempt.status)),
  );
  const contested = rows.some((attempt) =>
    ['charged_back', 'in_mediation'].includes(String(attempt.status)),
  );
  const mismatched = approved.some(
    (attempt) =>
      Number(attempt.amountCents) !== expectedCents ||
      String(attempt.currency || '') !== expectedCurrency,
  );
  const net = approved.reduce(
    (sum, attempt) =>
      sum + Math.max(0, (Number(attempt.amountCents) || 0) - (Number(attempt.refundedCents) || 0)),
    0,
  );
  const approvedDates = approved
    .map((attempt) => String(attempt.dateApproved || ''))
    .filter(Boolean)
    .sort();
  if (contested)
    return {
      state: rows.some((attempt) => attempt.status === 'charged_back') ? 'charged_back' : 'review',
      paidAmountCents: net,
      paidAt: approvedDates[0] || null,
    };
  if (reviewed || mismatched || net > expectedCents)
    return { state: 'review', paidAmountCents: net, paidAt: approvedDates[0] || null };
  if (approved.length > 0) {
    if (net <= 0)
      return { state: 'refunded', paidAmountCents: 0, paidAt: approvedDates[0] || null };
    if (net < expectedCents)
      return {
        state: 'partially_refunded',
        paidAmountCents: net,
        paidAt: approvedDates[0] || null,
      };
    return { state: 'paid', paidAmountCents: net, paidAt: approvedDates[0] || null };
  }
  if (
    rows.some((attempt) => ['in_process', 'pending', 'authorized'].includes(String(attempt.status)))
  )
    return { state: 'processing', paidAmountCents: 0, paidAt: null };
  if (rows.length > 0) {
    const latest = rows.sort((a, b) => attemptTime(a) - attemptTime(b)).at(-1);
    if (['rejected', 'cancelled'].includes(String(latest?.status)))
      return { state: 'rejected', paidAmountCents: 0, paidAt: null };
  }
  return { state: 'awaiting', paidAmountCents: 0, paidAt: null };
}

export function currentPaymentLink(charge: any) {
  return charge?.links?.length ? charge.links[charge.links.length - 1] : null;
}

export function paymentLinkIsOpen(link: any, now = new Date()) {
  return !!link && !link.closedAt && new Date(link.expiresAt).getTime() > now.getTime();
}

export function paymentProviderAttempts(payment: any) {
  const manual = payment?.manualResolution?.active;
  return !manual && paymentIsSettled(payment?.state);
}

export function syncPaymentState(payment: any, now = new Date()) {
  const previousState = String(payment.state || 'awaiting');
  const derived = derivePaymentState(payment.attempts || [], Number(payment.amountCents));
  let providerState: PaymentState = derived.state;
  if (
    (providerState === 'awaiting' || providerState === 'rejected') &&
    payment.links?.length &&
    !payment.links.some((link: any) => paymentLinkIsOpen(link, now))
  )
    providerState = 'expired';
  payment.providerState = providerState;
  payment.state = payment.manualResolution?.active ? 'paid_manual' : providerState;
  payment.paidAmountCents = payment.manualResolution?.active
    ? Number(payment.amountCents)
    : derived.paidAmountCents;
  if (payment.state === 'paid' && !payment.paidAt)
    payment.paidAt = derived.paidAt ? new Date(derived.paidAt) : now;
  if (payment.manualResolution?.active && !payment.paidAt) payment.paidAt = now;
  if (previousState !== payment.state) payment.stateUpdatedAt = now;
  return { previousState, state: String(payment.state) };
}

export function applyProviderPayment(
  charge: any,
  resource: MercadoPagoPaymentResource,
  options: { accountId?: string; now?: Date } = {},
) {
  const next = normalizeMercadoPagoPayment(resource);
  if (
    options.accountId &&
    resource.collector_id &&
    String(resource.collector_id) !== options.accountId
  )
    throw new Error('O pagamento pertence a outra conta do Mercado Pago.');
  if (!next.providerPaymentId) throw new Error('Pagamento do Mercado Pago sem identificador.');
  next.eligible =
    next.amountCents === Number(charge.amountCents) &&
    next.currency === String(charge.currency || 'BRL');
  next.reviewReason = next.eligible ? '' : 'Valor ou moeda diferentes da cobrança.';
  const attempts = (charge.attempts || []).map((attempt: any) =>
    typeof attempt.toObject === 'function' ? attempt.toObject() : attempt,
  );
  const index = attempts.findIndex(
    (attempt: AttemptLike) => attempt.providerPaymentId === next.providerPaymentId,
  );
  const previous = index >= 0 ? JSON.stringify(attempts[index]) : '';
  if (index >= 0) attempts[index] = next;
  else attempts.push(next);
  charge.attempts = attempts;
  const previousState = String(charge.state || 'awaiting');
  const result = syncPaymentState(charge, options.now || new Date());
  return {
    payment: charge,
    changed: previous !== JSON.stringify(next) || previousState !== result.state,
    previousState,
  };
}

export function paymentSummary(charge: any) {
  if (!charge) return null;
  const state = String(charge.state || 'awaiting');
  return {
    id: String(charge._id),
    state,
    label: paymentStateLabel(state),
    providerState: charge.providerState || state,
    amountCents: Number(charge.amountCents || 0),
    paidAmountCents: Number(charge.paidAmountCents || 0),
    paidAt: charge.paidAt || null,
    manuallyConfirmed: !!charge.manualResolution?.active,
  };
}

export async function paymentSummariesForOrders(userId: string, orders: any[]) {
  const ids = orders.map((order) => order._id).filter(Boolean);
  if (!ids.length) return new Map<string, ReturnType<typeof paymentSummary>>();
  const payments = await Payment.find({ userId, orderId: { $in: ids } }).lean();
  return new Map(payments.map((payment) => [String(payment.orderId), paymentSummary(payment)]));
}

export function fulfillmentPaymentSatisfied(order: any, payment: any) {
  if (payment) return paymentIsSettled(payment.state);
  return !!order.paymentConfirmedAt;
}

export function renderPaymentApprovedMessage(
  template: string,
  input: { orderNumber?: number | null; orderId?: unknown; amountCents: number },
) {
  const text = String(template || '').trim();
  if (!text) return '';
  const number = input.orderNumber
    ? String(input.orderNumber)
    : String(input.orderId || '').slice(-6);
  const value = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
    Math.max(0, Number(input.amountCents) || 0) / 100,
  );
  return text
    .replace(/\{\{\s*numero_pedido\s*\}\}/gi, () => number)
    .replace(/\{\{\s*valor\s*\}\}/gi, () => value)
    .trim();
}

export function paymentTeamNotification(payment: any, state: string) {
  const number = payment.orderNumber || String(payment.orderId || '').slice(-6);
  const who =
    String(payment.contactName || '').trim() ||
    String(payment.chatId || '').split('@')[0] ||
    'Cliente';
  const amount = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
    Math.max(0, Number(payment.paidAmountCents || payment.amountCents) || 0) / 100,
  );
  const link = `/?payment=${encodeURIComponent(String(payment._id))}#payments`;
  if (state === 'paid')
    return {
      title: `Pedido #${number} pago`,
      body: `${who} pagou ${amount} pelo Mercado Pago. O pedido está liberado para a próxima etapa.`,
      link,
      url: link,
      tag: `payment-${String(payment._id)}`,
    };
  if (state === 'paid_manual')
    return {
      title: `Pagamento manual no pedido #${number}`,
      body: `A equipe confirmou manualmente o pagamento de ${amount} de ${who}.`,
      link,
      url: link,
      tag: `payment-${String(payment._id)}`,
    };
  if (state === 'charged_back')
    return {
      title: `Pagamento contestado no pedido #${number}`,
      body: `${who} abriu uma contestação. O pedido voltou a ficar bloqueado para novas etapas.`,
      link,
      url: link,
      tag: `payment-${String(payment._id)}`,
    };
  if (state === 'refunded' || state === 'partially_refunded')
    return {
      title:
        state === 'refunded'
          ? `Pagamento estornado no pedido #${number}`
          : `Estorno parcial no pedido #${number}`,
      body:
        state === 'refunded'
          ? `O pagamento de ${who} foi estornado. O pedido não está mais quitado.`
          : `Parte do pagamento de ${who} foi estornada. O pedido não está mais integralmente pago.`,
      link,
      url: link,
      tag: `payment-${String(payment._id)}`,
    };
  return {
    title: `Pagamento precisa de revisão no pedido #${number}`,
    body: `O Mercado Pago informou um pagamento divergente ou duplicado de ${who}. Confira antes de liberar o pedido.`,
    link,
    url: link,
    tag: `payment-${String(payment._id)}`,
  };
}

export async function notifyPaymentTeam(
  userId: string,
  payment: any,
  state: string,
  settings: any,
  log?: { warn: (obj: unknown, message: string) => void },
) {
  if (!notificationEnabled(settings?.paymentNotifyEnabled)) return;
  if (
    !['paid', 'paid_manual', 'review', 'refunded', 'partially_refunded', 'charged_back'].includes(
      state,
    )
  )
    return;
  const payload = paymentTeamNotification(payment, state);
  const version = payment.stateUpdatedAt
    ? new Date(payment.stateUpdatedAt).getTime()
    : new Date().getTime();
  const notification = await createNotificationOnce(
    userId,
    payload,
    'payment',
    `payment:${String(payment._id)}:${state}:${version}`,
  );
  if (!notification) return;
  emit(userId, 'notification.created', notification);
  void sendNotificationToUser(userId, payload, (error, status) =>
    log?.warn({ err: error, status }, 'Payment push notification failed'),
  ).catch((error) => log?.warn({ err: error }, 'Payment push notification failed'));
}

export type CreateLinkInput = {
  payment: any;
  connection: MercadoPagoConnectionLike;
  expiresAt: Date;
  now?: Date;
};

/**
 * Cria uma nova preferência para a cobrança. A versão do link faz parte da chave de
 * idempotência: repetir a mesma versão recupera o mesmo link no provedor.
 */
export async function createPaymentLinkForCharge(input: CreateLinkInput) {
  const { payment, connection, expiresAt } = input;
  const now = input.now || new Date();
  const version = payment.links.length + 1;
  const preference = await createMercadoPagoPreference(
    { accessToken: connection.accessToken, webhookSecret: connection.webhookSecret },
    {
      connectionId: String(connection._id),
      paymentId: String(payment._id),
      orderId: String(payment.orderId),
      orderNumber: payment.orderNumber,
      title: payment.orderNumber
        ? `Pedido #${payment.orderNumber}`
        : `Pedido ${String(payment.orderId).slice(-6)}`,
      amountCents: Number(payment.amountCents),
      expiresAt,
      idempotencyKey: `payment-${payment._id}-link-${version}`,
    },
  );
  payment.links.push({
    id: `link-${version}`,
    preferenceId: preference.preferenceId,
    checkoutUrl: preference.checkoutUrl,
    expiresAt,
    createdAt: now,
    closedAt: null,
    closeReason: '',
  });
  payment.stateUpdatedAt = now;
  await payment.save();
  return payment.links[payment.links.length - 1];
}

export function paymentView(payment: any, options: { testEnvironment?: boolean } = {}) {
  const current = currentPaymentLink(payment);
  return {
    id: String(payment._id),
    orderId: String(payment.orderId),
    orderNumber: payment.orderNumber || null,
    chatId: payment.chatId,
    contactName: payment.contactName || '',
    amountCents: payment.amountCents,
    paidAmountCents: payment.paidAmountCents || 0,
    currency: payment.currency || 'BRL',
    orderValueCents: payment.orderValueCents,
    deliveryFeeCents: payment.deliveryFeeCents || 0,
    deliveryFeeWaived: !!payment.deliveryFeeWaived,
    state: payment.state,
    testEnvironment: !!options.testEnvironment,
    label: paymentStateLabel(payment.state),
    providerState: payment.providerState || payment.state,
    providerLabel: paymentStateLabel(payment.providerState || payment.state),
    checkoutUrl: current?.checkoutUrl || '',
    linkExpiresAt: current?.expiresAt || null,
    linkOpen: paymentLinkIsOpen(current),
    paidAt: payment.paidAt || null,
    createdAt: payment.createdAt,
    stateUpdatedAt: payment.stateUpdatedAt || null,
    lastSyncedAt: payment.lastSyncedAt || null,
    linkDeliveryStatus: payment.linkDeliveryStatus || 'pending',
    linkDeliveryError: payment.linkDeliveryError || '',
    customerConfirmationStatus: payment.customerConfirmationStatus || 'pending',
    customerConfirmationAt: payment.customerConfirmationAt || null,
    customerConfirmationError: payment.customerConfirmationError || '',
    manualResolution: payment.manualResolution?.active
      ? {
          active: true,
          reason: payment.manualResolution.reason,
          createdAt: payment.manualResolution.createdAt,
          providerState: payment.manualResolution.providerState,
          providerVerified: payment.manualResolution.providerVerified,
        }
      : null,
    manualAudit: (payment.manualAudit || []).map((entry: any) => ({
      action: entry.action,
      at: entry.at,
      by: String(entry.by),
      reason: entry.reason,
      providerState: entry.providerState,
      providerVerified: entry.providerVerified,
    })),
    attempts: (payment.attempts || []).map((attempt: any) => ({
      providerPaymentId: attempt.providerPaymentId,
      status: attempt.status,
      statusDetail: attempt.statusDetail,
      amountCents: attempt.amountCents,
      refundedCents: attempt.refundedCents || 0,
      currency: attempt.currency,
      methodId: attempt.methodId,
      paymentTypeId: attempt.paymentTypeId,
      dateCreated: attempt.dateCreated,
      dateApproved: attempt.dateApproved,
      dateLastUpdated: attempt.dateLastUpdated,
      eligible: attempt.eligible !== false,
      reviewReason: attempt.reviewReason || '',
    })),
    links: (payment.links || []).map((link: any) => ({
      id: link.id,
      preferenceId: link.preferenceId,
      checkoutUrl: link.checkoutUrl,
      expiresAt: link.expiresAt,
      createdAt: link.createdAt,
      closedAt: link.closedAt || null,
      closeReason: link.closeReason || '',
    })),
  };
}
