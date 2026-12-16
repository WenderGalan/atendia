import { Conversation, Order, Payment, Settings } from '../db/models.js';
import type { MercadoPagoPaymentResource } from '../integrations/mercadoPago.js';
import { withAutomaticFooter } from '../utils/automaticFooter.js';
import { emit, send } from './engine.js';
import {
  applyProviderPayment,
  notifyPaymentTeam,
  renderPaymentApprovedMessage,
  syncPaymentState,
} from './payments.js';
import {
  createNotificationOnce,
  notificationEnabled,
  sendNotificationToUser,
} from './notifications.js';
import { finishSimulationPaymentConfirmation } from './simulationChat.js';

type Logger = {
  warn: (obj: unknown, message: string) => void;
};

export async function claimPaymentSync(userId: string, paymentId: string) {
  const now = new Date();
  return Payment.findOneAndUpdate(
    {
      _id: paymentId,
      userId,
      $or: [
        { syncLockedUntil: { $exists: false } },
        { syncLockedUntil: null },
        { syncLockedUntil: { $lt: now } },
      ],
    },
    { $set: { syncLockedUntil: new Date(now.getTime() + 60_000) } },
    { new: true },
  );
}

async function completeCustomerConfirmation(payment: any, settings: any, log?: Logger) {
  if (payment.state !== 'paid' || payment.customerConfirmationStatus !== 'pending') return;
  if (!notificationEnabled(settings.paymentCustomerNotifyEnabled)) {
    await Payment.updateOne(
      { _id: payment._id, userId: payment.userId },
      { $set: { customerConfirmationStatus: 'skipped' } },
    );
    return;
  }
  const body = renderPaymentApprovedMessage(settings.paymentApprovedMessage, {
    orderNumber: payment.orderNumber,
    orderId: payment.orderId,
    amountCents: payment.amountCents,
  });
  const order = await Order.findOne({ _id: payment.orderId, userId: payment.userId })
    .select('origin')
    .lean();
  const simulation =
    order?.origin === 'simulation' || String(payment.chatId || '') === '__simulation__';
  const conversation = simulation
    ? true
    : await Conversation.exists({ userId: payment.userId, chatId: payment.chatId });
  if (!body || !conversation) {
    await Payment.updateOne(
      { _id: payment._id, userId: payment.userId },
      {
        $set: {
          customerConfirmationStatus: 'failed',
          customerConfirmationError: !body
            ? 'Mensagem de pagamento confirmado em branco.'
            : 'Conversa não disponível.',
        },
      },
    );
    return;
  }
  const claimed = await Payment.findOneAndUpdate(
    {
      _id: payment._id,
      userId: payment.userId,
      state: 'paid',
      customerConfirmationStatus: 'pending',
    },
    {
      $set: {
        customerConfirmationStatus: 'sending',
        customerConfirmationAt: new Date(),
        customerConfirmationError: '',
      },
    },
    { new: true },
  );
  if (!claimed) return;
  try {
    const text = withAutomaticFooter(body, settings.automaticReplyFooter);
    if (simulation) {
      const shown = await finishSimulationPaymentConfirmation(String(payment.userId), text);
      if (!shown) throw new Error('Não foi possível mostrar a confirmação na simulação.');
    } else {
      await send(String(payment.userId), payment.chatId, text);
    }
    await Payment.updateOne(
      { _id: payment._id, userId: payment.userId },
      { $set: { customerConfirmationStatus: 'sent' } },
    );
    emit(String(payment.userId), 'payment.updated', { id: String(payment._id) });
  } catch (error) {
    log?.warn(
      { err: error, paymentId: String(payment._id) },
      'Payment confirmation message failed',
    );
    await Payment.updateOne(
      { _id: payment._id, userId: payment.userId },
      {
        $set: {
          customerConfirmationStatus: 'failed',
          customerConfirmationError: 'Não foi possível enviar pelo WhatsApp.',
        },
      },
    );
    emit(String(payment.userId), 'payment.updated', { id: String(payment._id) });
  }
}

export async function syncPaymentFromResources(
  userId: string,
  paymentId: string,
  resources: MercadoPagoPaymentResource[],
  options: { accountId: string; log?: Logger } = { accountId: '' },
) {
  const payment = await claimPaymentSync(userId, paymentId);
  if (!payment) return { busy: true as const, payment: null, previousState: '', state: '' };
  const previousState = String(payment.state || 'awaiting');
  const previousProviderState = String(payment.providerState || 'awaiting');
  try {
    for (const resource of resources) {
      if (String(resource.external_reference || '') !== String(payment._id)) continue;
      applyProviderPayment(payment, resource, { accountId: options.accountId });
    }
    if (!resources.length) syncPaymentState(payment);
    payment.lastSyncedAt = new Date();
    await payment.save();
    const settings = await Settings.findOne({ userId }).lean();
    const current = payment.toObject();
    if (settings && current.state !== previousState)
      await notifyPaymentTeam(userId, current, current.state, settings, options.log);
    if (
      settings &&
      notificationEnabled(settings.paymentNotifyEnabled) &&
      current.manualResolution?.active &&
      current.providerState === 'paid' &&
      previousProviderState !== 'paid'
    ) {
      const payload = {
        title: `Possível pagamento duplicado no pedido #${
          current.orderNumber || String(current.orderId).slice(-6)
        }`,
        body: 'O Mercado Pago aprovou um pagamento depois de uma confirmação manual. Confira os valores antes de estornar.',
        link: `/?payment=${encodeURIComponent(String(current._id))}#payments`,
      };
      const notification = await createNotificationOnce(
        userId,
        payload,
        'payment',
        `payment:${String(current._id)}:manual-duplicate`,
      );
      if (notification) {
        emit(userId, 'notification.created', notification);
        void sendNotificationToUser(userId, payload, (error, status) =>
          options.log?.warn({ err: error, status }, 'Payment push notification failed'),
        ).catch((error) => options.log?.warn({ err: error }, 'Payment push notification failed'));
      }
    }
    emit(userId, 'payment.updated', { id: String(payment._id) });
    emit(userId, 'order.updated', { _id: String(payment.orderId) });
    if (current.state === 'paid' && current.customerConfirmationStatus === 'pending')
      await completeCustomerConfirmation(payment, settings, options.log);
    return {
      busy: false as const,
      payment: payment.toObject(),
      previousState,
      state: current.state,
    };
  } finally {
    await Payment.updateOne({ _id: payment._id, userId }, { $set: { syncLockedUntil: null } });
  }
}

export async function paymentIsEligibleForFulfillment(userId: string, order: any) {
  const payment = await Payment.findOne({ userId, orderId: order._id }).lean();
  if (payment) return ['paid', 'paid_manual'].includes(String(payment.state));
  return !!order.paymentConfirmedAt;
}
