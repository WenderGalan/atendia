import type { FastifyReply, FastifyRequest } from 'fastify';
import mongoose from 'mongoose';
import { z } from 'zod';
import { config } from '../../config.js';
import { MercadoPagoConnection, Order, Payment, userSettings } from '../../db/models.js';
import {
  closeMercadoPagoPreference,
  mercadoPagoConnectionIsTest,
  MercadoPagoError,
  searchMercadoPagoPayments,
  validateMercadoPagoToken,
} from '../../integrations/mercadoPago.js';
import { emit, send } from '../../services/engine.js';
import { buildOrderConfirmedMessage } from '../../services/orders.js';
import {
  createPaymentLinkForCharge,
  currentPaymentLink,
  notifyPaymentTeam,
  paymentLinkIsOpen,
  paymentCanBeDeleted,
  paymentStateLabel,
  paymentView,
  renderPaymentApprovedMessage,
  syncPaymentState,
} from '../../services/payments.js';
import { syncPaymentFromResources } from '../../services/paymentSync.js';
import { withAutomaticFooter } from '../../utils/automaticFooter.js';
import { id, params } from '../context.js';
import {
  finishSimulationOrderReview,
  finishSimulationPaymentConfirmation,
} from '../../services/simulationChat.js';

function error(reply: FastifyReply, status: number, message: string) {
  reply.code(status);
  return { error: message };
}

async function findPayment(req: FastifyRequest) {
  const paymentId = params(req);
  if (!mongoose.isValidObjectId(paymentId)) return null;
  return Payment.findOne({ _id: paymentId, userId: id(req) });
}

async function connectionFor(payment: any) {
  return MercadoPagoConnection.findOne({
    _id: payment.connectionId,
    userId: payment.userId,
  });
}

async function paymentViewFor(payment: any) {
  return paymentView(payment, {
    testEnvironment: mercadoPagoConnectionIsTest(await connectionFor(payment)),
  });
}

async function queryProvider(payment: any) {
  const connection = await connectionFor(payment);
  if (!connection)
    throw new MercadoPagoError('A conexão do pagamento não está disponível.', 409, false);
  const resources = await searchMercadoPagoPayments(connection.accessToken, String(payment._id));
  const filtered = resources.filter(
    (resource) =>
      String(resource.external_reference || '') === String(payment._id) &&
      (!resource.collector_id || String(resource.collector_id) === String(connection.accountId)),
  );
  return { connection, resources: filtered };
}

async function syncNow(payment: any, log?: any) {
  const { connection, resources } = await queryProvider(payment);
  const result = await syncPaymentFromResources(
    String(payment.userId),
    String(payment._id),
    resources,
    { accountId: connection.accountId, log },
  );
  if (result.busy)
    throw new MercadoPagoError('Outra atualização deste pagamento está em andamento.', 409);
  return result;
}

export async function listPayments(req: FastifyRequest) {
  const query = z
    .object({
      state: z
        .enum([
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
        ])
        .optional(),
      search: z.string().trim().max(100).optional(),
      cursor: z.coerce.number().int().min(0).default(0),
    })
    .parse(req.query);
  const filter: any = { userId: id(req) };
  if (query.state) filter.state = query.state;
  if (query.search) {
    const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { contactName: { $regex: escaped, $options: 'i' } },
      { chatId: { $regex: escaped, $options: 'i' } },
      ...(/^\d+$/.test(query.search) ? [{ orderNumber: Number(query.search) }] : []),
    ];
  }
  const pageSize = 10;
  const rows = await Payment.find(filter)
    .sort({ createdAt: -1 })
    .skip(query.cursor)
    .limit(pageSize + 1)
    .lean();
  const hasMore = rows.length > pageSize;
  return {
    items: await Promise.all(rows.slice(0, pageSize).map(paymentViewFor)),
    nextCursor: hasMore ? query.cursor + pageSize : null,
  };
}

export async function getPayment(req: FastifyRequest, reply: FastifyReply) {
  const payment = await findPayment(req);
  if (!payment) return error(reply, 404, 'Pagamento não encontrado.');
  const order = await Order.findOne({ _id: payment.orderId, userId: id(req) })
    .select('status fulfillment delivery paymentConfirmedAt')
    .lean();
  return { payment: await paymentViewFor(payment.toObject()), order: order || null };
}

export async function deletePayment(req: FastifyRequest, reply: FastifyReply) {
  const payment = await findPayment(req);
  if (!payment) return error(reply, 404, 'Pagamento não encontrado.');
  const connection = await connectionFor(payment);
  const testEnvironment = mercadoPagoConnectionIsTest(connection);
  const blockedMessage = testEnvironment
    ? 'Pagamentos em processamento, em revisão, estornados ou contestados não podem ser excluídos.'
    : 'Somente cobranças ainda não pagas podem ser excluídas. Pagamentos aprovados, em processamento ou em revisão permanecem no histórico.';
  const allowedStates = testEnvironment
    ? ['awaiting', 'rejected', 'expired', 'paid', 'paid_manual']
    : ['awaiting', 'rejected', 'expired'];
  if (!paymentCanBeDeleted(payment.state, testEnvironment))
    return error(reply, 409, blockedMessage);
  try {
    await syncNow(payment, req.log);
  } catch (err) {
    if (err instanceof MercadoPagoError) return error(reply, err.status, err.message);
    req.log.warn({ err, paymentId: String(payment._id) }, 'Payment delete check failed');
    return error(reply, 502, 'Não foi possível consultar o pagamento no Mercado Pago agora.');
  }
  let fresh = await Payment.findOne({ _id: payment._id, userId: id(req) });
  if (!fresh) return error(reply, 404, 'Pagamento não encontrado.');
  if (!paymentCanBeDeleted(fresh.state, testEnvironment))
    return error(
      reply,
      409,
      'A cobrança mudou de situação e não pode mais ser excluída. Consulte a página novamente.',
    );
  const link = currentPaymentLink(fresh);
  if (link && paymentLinkIsOpen(link)) {
    let closed = false;
    try {
      if (!connection)
        return error(
          reply,
          409,
          'A conexão do pagamento não está disponível para encerrar o link.',
        );
      await closeMercadoPagoPreference(
        { accessToken: connection.accessToken, webhookSecret: connection.webhookSecret },
        link.preferenceId,
      );
      link.closedAt = new Date();
      link.closeReason = 'cobrança excluída';
      await fresh.save();
      closed = true;
    } catch (err) {
      const testPaid =
        testEnvironment && ['paid', 'paid_manual'].includes(String(fresh.state || ''));
      req.log.warn(
        { err, paymentId: String(fresh._id) },
        'Could not close payment link for deletion',
      );
      if (!testPaid)
        return error(
          reply,
          409,
          'Não foi possível encerrar o link aberto no Mercado Pago. Tente novamente ou aguarde a validade terminar.',
        );
    }
    if (closed) {
      try {
        await syncNow(fresh, req.log);
      } catch (err) {
        if (err instanceof MercadoPagoError) return error(reply, err.status, err.message);
        return error(reply, 502, 'Não foi possível confirmar a situação do pagamento agora.');
      }
      fresh = await Payment.findOne({ _id: payment._id, userId: id(req) });
      if (!fresh) return { ok: true };
      if (!paymentCanBeDeleted(fresh.state, testEnvironment))
        return error(
          reply,
          409,
          'A cobrança recebeu uma atualização e não pode ser excluída. Consulte a página novamente.',
        );
    }
  }
  const removed = await Payment.findOneAndDelete({
    _id: fresh._id,
    userId: id(req),
    state: { $in: allowedStates },
  });
  if (!removed)
    return error(reply, 409, 'A cobrança mudou de situação e não pode mais ser excluída.');
  emit(id(req), 'payment.updated', { id: String(fresh._id) });
  return { ok: true };
}

export async function recheckPayment(req: FastifyRequest, reply: FastifyReply) {
  const payment = await findPayment(req);
  if (!payment) return error(reply, 404, 'Pagamento não encontrado.');
  try {
    await syncNow(payment, req.log);
    const fresh = await Payment.findOne({ _id: payment._id, userId: id(req) }).lean();
    return { payment: await paymentViewFor(fresh) };
  } catch (err) {
    if (err instanceof MercadoPagoError) return error(reply, err.status, err.message);
    req.log.warn({ err, paymentId: String(payment._id) }, 'Payment manual sync failed');
    return error(reply, 502, 'Não foi possível verificar o pagamento no Mercado Pago agora.');
  }
}

export async function reissuePaymentLink(req: FastifyRequest, reply: FastifyReply) {
  const payment = await findPayment(req);
  if (!payment) return error(reply, 404, 'Pagamento não encontrado.');
  const order = await Order.findOne({
    _id: payment.orderId,
    userId: id(req),
    status: 'CONFIRMED',
  });
  if (!order) return error(reply, 409, 'O pedido não está mais disponível para nova cobrança.');
  const settings = await userSettings(id(req));
  if (!settings.mercadoPagoEnabled)
    return error(reply, 409, 'Ative o pagamento pelo Mercado Pago para gerar um novo link.');
  try {
    await syncNow(payment, req.log);
  } catch (err) {
    if (err instanceof MercadoPagoError && err.status !== 409)
      return error(reply, 502, 'Não foi possível consultar o link anterior no Mercado Pago.');
    return error(
      reply,
      409,
      err instanceof Error ? err.message : 'Não foi possível verificar o pagamento.',
    );
  }
  const fresh = await Payment.findOne({ _id: payment._id, userId: id(req) });
  if (!fresh) return error(reply, 404, 'Pagamento não encontrado.');
  if (
    ['paid', 'paid_manual', 'refunded', 'partially_refunded', 'charged_back', 'review'].includes(
      fresh.state,
    )
  )
    return error(reply, 409, 'Este pagamento não pode receber um novo link.');
  if (fresh.providerState === 'processing' || fresh.state === 'processing')
    return error(
      reply,
      409,
      'Há um pagamento em andamento no Mercado Pago. Aguarde a confirmação.',
    );
  const link = currentPaymentLink(fresh);
  if (paymentLinkIsOpen(link))
    return error(reply, 409, 'O link atual ainda está válido e não pode ser substituído.');
  const connection = await connectionFor(fresh);
  if (!connection) return error(reply, 409, 'A conexão do Mercado Pago não está disponível.');
  try {
    if (link && !link.closedAt) {
      link.closedAt = new Date();
      link.closeReason = 'substituído por um novo link';
    }
    const newLink = await createPaymentLinkForCharge({
      payment: fresh,
      connection,
      expiresAt: new Date(Date.now() + settings.mercadoPagoLinkExpiryMinutes * 60_000),
    });
    fresh.linkDeliveryStatus = 'pending';
    fresh.linkDeliveryError = '';
    syncPaymentState(fresh);
    await fresh.save();
    emit(id(req), 'payment.updated', { id: String(fresh._id) });
    return { payment: await paymentViewFor(fresh.toObject()), link: newLink };
  } catch (err) {
    if (err instanceof MercadoPagoError) return error(reply, err.status, err.message);
    req.log.warn({ err, paymentId: String(fresh._id) }, 'Payment link reissue failed');
    return error(reply, 502, 'Não foi possível gerar um novo link agora.');
  }
}

export async function resendPaymentLink(req: FastifyRequest, reply: FastifyReply) {
  const payment = await findPayment(req);
  if (!payment) return error(reply, 404, 'Pagamento não encontrado.');
  const link = currentPaymentLink(payment);
  if (
    !link ||
    !paymentLinkIsOpen(link) ||
    payment.manualResolution?.active ||
    ['paid', 'paid_manual', 'review', 'refunded', 'partially_refunded', 'charged_back'].includes(
      payment.state,
    )
  )
    return error(reply, 409, 'Este link não está mais disponível para envio.');
  const order = await Order.findOne({
    _id: payment.orderId,
    userId: id(req),
    status: 'CONFIRMED',
  });
  if (!order) return error(reply, 409, 'O pedido não está mais disponível para receber o link.');
  const settings = await userSettings(id(req));
  if (!/\{\{\s*link_pagamento\s*\}\}/i.test(String(settings.orderConfirmedMessage || '')))
    return error(reply, 409, 'Adicione a variável Link de pagamento à mensagem ao confirmar.');
  const body = buildOrderConfirmedMessage(
    settings.orderConfirmedMessage,
    Number(payment.orderValueCents),
    Number(payment.deliveryFeeCents),
    {
      deliveryFeeWaived: payment.deliveryFeeWaived,
      paymentLink: link.checkoutUrl,
    },
  );
  if (!body)
    return error(reply, 409, 'Configure a mensagem ao confirmar antes de reenviar o link.');
  try {
    await Payment.updateOne(
      { _id: payment._id, userId: id(req) },
      { $set: { linkDeliveryStatus: 'sending', linkDeliveryAt: new Date() } },
    );
    const text = withAutomaticFooter(body, settings.automaticReplyFooter);
    if (order.origin === 'simulation') {
      const shown = await finishSimulationOrderReview(
        id(req),
        { body: text, action: 'order-confirmed' },
        { allowAi: true },
      );
      if (!shown) throw new Error('Não foi possível mostrar o link na simulação.');
    } else {
      await send(id(req), payment.chatId, text);
    }
    await Payment.updateOne(
      { _id: payment._id, userId: id(req) },
      { $set: { linkDeliveryStatus: 'sent', linkDeliveryError: '' } },
    );
    emit(id(req), 'payment.updated', { id: String(payment._id) });
    return { message: body };
  } catch {
    await Payment.updateOne(
      { _id: payment._id, userId: id(req) },
      {
        $set: {
          linkDeliveryStatus: 'failed',
          linkDeliveryError: 'Não foi possível enviar pelo WhatsApp.',
        },
      },
    );
    return error(
      reply,
      502,
      'Não foi possível enviar o link pelo WhatsApp agora. Tente novamente.',
    );
  }
}

export async function resendPaymentConfirmation(req: FastifyRequest, reply: FastifyReply) {
  const payment = await findPayment(req);
  if (!payment) return error(reply, 404, 'Pagamento não encontrado.');
  if (!['paid', 'paid_manual'].includes(payment.state))
    return error(reply, 409, 'Confirme o pagamento antes de enviar a mensagem ao cliente.');
  const order = await Order.findOne({
    _id: payment.orderId,
    userId: id(req),
  }).lean();
  const settings = await userSettings(id(req));
  const body = renderPaymentApprovedMessage(settings.paymentApprovedMessage, {
    orderNumber: payment.orderNumber,
    orderId: payment.orderId,
    amountCents: payment.amountCents,
  });
  if (!body)
    return error(reply, 409, 'Configure a mensagem de pagamento confirmado antes de enviar.');
  try {
    await Payment.updateOne(
      { _id: payment._id, userId: id(req) },
      { $set: { customerConfirmationStatus: 'sending', customerConfirmationAt: new Date() } },
    );
    const text = withAutomaticFooter(body, settings.automaticReplyFooter);
    if (order?.origin === 'simulation') {
      const shown = await finishSimulationPaymentConfirmation(id(req), text);
      if (!shown) throw new Error('Não foi possível mostrar a confirmação na simulação.');
    } else {
      await send(id(req), payment.chatId, text);
    }
    await Payment.updateOne(
      { _id: payment._id, userId: id(req) },
      { $set: { customerConfirmationStatus: 'sent', customerConfirmationError: '' } },
    );
    emit(id(req), 'payment.updated', { id: String(payment._id) });
    return { message: body };
  } catch {
    await Payment.updateOne(
      { _id: payment._id, userId: id(req) },
      {
        $set: {
          customerConfirmationStatus: 'failed',
          customerConfirmationError: 'Não foi possível enviar pelo WhatsApp.',
        },
      },
    );
    return error(
      reply,
      502,
      'Não foi possível enviar a confirmação pelo WhatsApp agora. Tente novamente.',
    );
  }
}

export async function manualConfirmPayment(req: FastifyRequest, reply: FastifyReply) {
  const { reason, acceptRisk } = z
    .object({
      reason: z.string().trim().min(5).max(500),
      acceptRisk: z.boolean().default(false),
    })
    .parse(req.body ?? {});
  const payment = await findPayment(req);
  if (!payment) return error(reply, 404, 'Pagamento não encontrado.');
  if (payment.manualResolution?.active)
    return error(reply, 409, 'Este pagamento já foi confirmado manualmente.');
  const order = await Order.findOne({
    _id: payment.orderId,
    userId: id(req),
    status: 'CONFIRMED',
  });
  if (!order) return error(reply, 409, 'O pedido não está disponível para confirmação manual.');
  let providerVerified = false;
  let providerState = payment.providerState || payment.state;
  let syncAvailable = true;
  try {
    await syncNow(payment, req.log);
    providerVerified = true;
  } catch (err) {
    syncAvailable = false;
    req.log.warn({ err, paymentId: String(payment._id) }, 'Manual payment provider check failed');
  }
  const fresh = await Payment.findOne({ _id: payment._id, userId: id(req) });
  if (!fresh) return error(reply, 404, 'Pagamento não encontrado.');
  providerState = fresh.providerState || fresh.state;
  if (['paid', 'refunded', 'partially_refunded', 'charged_back', 'review'].includes(fresh.state))
    return error(reply, 409, 'O resultado do Mercado Pago não pode ser substituído manualmente.');
  const risky =
    !syncAvailable || ['processing', 'awaiting', 'rejected', 'expired'].includes(providerState);
  if (risky && !acceptRisk)
    return error(
      reply,
      409,
      'Confirme que entende o risco de o cliente também pagar pelo link antes de prosseguir.',
    );
  const connection = await connectionFor(fresh);
  const link = currentPaymentLink(fresh);
  if (connection && link && paymentLinkIsOpen(link)) {
    try {
      await closeMercadoPagoPreference(
        { accessToken: connection.accessToken, webhookSecret: connection.webhookSecret },
        link.preferenceId,
      );
      link.closedAt = new Date();
      link.closeReason = 'confirmação manual do pagamento';
    } catch (err) {
      req.log.warn({ err, paymentId: String(fresh._id) }, 'Could not close payment link');
    }
  }
  const now = new Date();
  fresh.manualResolution = {
    active: true,
    reason,
    createdAt: now,
    createdBy: new mongoose.Types.ObjectId(id(req)),
    providerState,
    providerVerified,
    reverseReason: '',
  };
  fresh.manualAudit.push({
    action: 'manual-confirm',
    at: now,
    by: new mongoose.Types.ObjectId(id(req)),
    reason,
    providerState,
    providerVerified,
  });
  syncPaymentState(fresh, now);
  fresh.stateUpdatedAt = now;
  await fresh.save();
  emit(id(req), 'payment.updated', { id: String(fresh._id) });
  emit(id(req), 'order.updated', { _id: String(fresh.orderId) });
  await notifyPaymentTeam(
    id(req),
    fresh.toObject(),
    'paid_manual',
    await userSettings(id(req)),
    req.log,
  );
  return { payment: await paymentViewFor(fresh.toObject()) };
}

export async function reverseManualPayment(req: FastifyRequest, reply: FastifyReply) {
  const { reason } = z.object({ reason: z.string().trim().min(5).max(500) }).parse(req.body ?? {});
  const payment = await findPayment(req);
  if (!payment) return error(reply, 404, 'Pagamento não encontrado.');
  if (!payment.manualResolution?.active)
    return error(reply, 409, 'Este pagamento não tem confirmação manual para desfazer.');
  const order = await Order.findOne({
    _id: payment.orderId,
    userId: id(req),
    status: 'CONFIRMED',
  });
  if (!order || (order.fulfillment === 'DELIVERY' && order.delivery))
    return error(reply, 409, 'O atendimento já começou e não pode ser revertido por aqui.');
  const now = new Date();
  payment.manualResolution.active = false;
  payment.manualResolution.reversedAt = now;
  payment.manualResolution.reversedBy = new mongoose.Types.ObjectId(id(req));
  payment.manualResolution.reverseReason = reason;
  payment.manualAudit.push({
    action: 'manual-reverse',
    at: now,
    by: new mongoose.Types.ObjectId(id(req)),
    reason,
    providerState: payment.providerState || payment.state,
    providerVerified: false,
  });
  syncPaymentState(payment, now);
  if (!['paid', 'paid_manual'].includes(payment.state)) payment.paidAt = undefined;
  payment.stateUpdatedAt = now;
  await payment.save();
  emit(id(req), 'payment.updated', { id: String(payment._id) });
  emit(id(req), 'order.updated', { _id: String(payment.orderId) });
  return { payment: await paymentViewFor(payment.toObject()) };
}

export async function testMercadoPago(req: FastifyRequest, reply: FastifyReply) {
  const { accessToken: supplied } = z
    .object({ accessToken: z.string().trim().max(500).optional() })
    .parse(req.body ?? {});
  const settings = await userSettings(id(req));
  const connection = settings.mercadoPagoConnectionId
    ? await MercadoPagoConnection.findOne({
        _id: settings.mercadoPagoConnectionId,
        userId: id(req),
      }).lean()
    : null;
  const token = supplied || connection?.accessToken || '';
  if (!token) return error(reply, 400, 'Informe o Access Token do Mercado Pago.');
  try {
    return { account: await validateMercadoPagoToken(token) };
  } catch (err) {
    if (err instanceof MercadoPagoError) return error(reply, err.status, err.message);
    return error(reply, 502, 'Não foi possível validar a conexão com o Mercado Pago agora.');
  }
}

export function paymentStateText(state: string) {
  return paymentStateLabel(state);
}
