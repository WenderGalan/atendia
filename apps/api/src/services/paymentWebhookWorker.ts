import { MercadoPagoConnection, Payment, PaymentEvent } from '../db/models.js';
import {
  getMercadoPagoPayment,
  MercadoPagoError,
  searchMercadoPagoPayments,
} from '../integrations/mercadoPago.js';
import { syncPaymentFromResources } from './paymentSync.js';

type Logger = {
  warn: (obj: unknown, message: string) => void;
};

let timer: NodeJS.Timeout | null = null;
let reconcileTimer: NodeJS.Timeout | null = null;
let running = false;
let reconciling = false;

export async function registerPaymentEvent(input: {
  userId: string;
  connectionId: string;
  providerPaymentId: string;
}) {
  const key = {
    connectionId: input.connectionId,
    providerPaymentId: input.providerPaymentId,
  };
  try {
    const existing = await PaymentEvent.findOne(key);
    if (!existing) {
      await PaymentEvent.create({ ...key, userId: input.userId });
      return;
    }
    if (existing.status !== 'processing')
      await PaymentEvent.updateOne(
        { _id: existing._id },
        { $set: { status: 'pending', nextAttemptAt: new Date(), lastError: '' } },
      );
  } catch (error) {
    if ((error as { code?: number })?.code !== 11000) throw error;
  }
}

async function processEvent(event: any, log?: Logger) {
  const connection = await MercadoPagoConnection.findOne({ _id: event.connectionId });
  if (!connection || String(connection.userId) !== String(event.userId))
    throw new MercadoPagoError('A conta do webhook não está mais disponível.', 409, false);
  let resource;
  try {
    resource = await getMercadoPagoPayment(connection.accessToken, event.providerPaymentId);
  } catch (error) {
    if (error instanceof MercadoPagoError && error.status === 404) return;
    throw error;
  }
  if (resource.collector_id && String(resource.collector_id) !== String(connection.accountId))
    return;
  const reference = String(resource.external_reference || '');
  const payment = /^[a-f0-9]{24}$/i.test(reference)
    ? await Payment.findOne({ _id: reference, userId: event.userId }).lean()
    : null;
  if (!payment) return;
  const result = await syncPaymentFromResources(
    String(event.userId),
    String(payment._id),
    [resource],
    { accountId: connection.accountId, log },
  );
  if (result.busy)
    throw new MercadoPagoError('Outra atualização deste pagamento está em andamento.', 503, true);
}

export async function runPaymentEvents(log?: Logger) {
  if (running) return;
  running = true;
  try {
    while (true) {
      const now = new Date();
      const event = await PaymentEvent.findOneAndUpdate(
        {
          $or: [
            { status: 'pending', nextAttemptAt: { $lte: now } },
            { status: 'failed', nextAttemptAt: { $lte: now } },
            { status: 'processing', lockedUntil: { $lte: now } },
          ],
        },
        {
          $set: {
            status: 'processing',
            lockedUntil: new Date(now.getTime() + 60_000),
          },
        },
        { sort: { nextAttemptAt: 1 }, new: true },
      );
      if (!event) break;
      try {
        await processEvent(event, log);
        await PaymentEvent.updateOne(
          { _id: event._id },
          { $set: { status: 'done', lockedUntil: null, lastError: '' } },
        );
      } catch (error) {
        const attempts = Number(event.attempts || 0) + 1;
        const delay = Math.min(300_000, 5_000 * 2 ** Math.min(attempts, 6));
        await PaymentEvent.updateOne(
          { _id: event._id },
          {
            $set: {
              status: 'failed',
              attempts,
              nextAttemptAt:
                attempts >= 12
                  ? new Date('2100-01-01T00:00:00.000Z')
                  : new Date(Date.now() + delay),
              lockedUntil: null,
              lastError:
                error instanceof MercadoPagoError
                  ? error.message
                  : 'Não foi possível processar a atualização do pagamento.',
            },
          },
        );
        log?.warn(
          { err: error, eventId: String(event._id), attempts },
          'Payment event processing failed',
        );
      }
    }
  } finally {
    running = false;
  }
}

export async function reconcileOpenPayments(log?: Logger) {
  if (reconciling) return;
  reconciling = true;
  try {
    const rows = await Payment.find({
      state: { $in: ['awaiting', 'processing', 'rejected', 'expired'] },
    })
      .select('_id userId connectionId')
      .sort({ createdAt: 1 })
      .limit(20)
      .lean();
    for (const row of rows) {
      const connection = await MercadoPagoConnection.findOne({ _id: row.connectionId });
      if (!connection) continue;
      try {
        const resources = await searchMercadoPagoPayments(connection.accessToken, String(row._id));
        await syncPaymentFromResources(String(row.userId), String(row._id), resources, {
          accountId: connection.accountId,
          log,
        });
      } catch (error) {
        log?.warn({ err: error, paymentId: String(row._id) }, 'Payment reconciliation failed');
      }
    }
  } finally {
    reconciling = false;
  }
}

export function startPaymentWebhookWorker(log?: Logger) {
  if (timer) return;
  timer = setInterval(() => {
    void runPaymentEvents(log).catch((error) =>
      log?.warn({ err: error }, 'Payment event worker failed'),
    );
  }, 2000);
  timer.unref?.();
  void runPaymentEvents(log).catch((error) =>
    log?.warn({ err: error }, 'Payment event worker failed'),
  );
  reconcileTimer = setInterval(() => {
    void reconcileOpenPayments(log).catch((error) =>
      log?.warn({ err: error }, 'Payment reconciliation failed'),
    );
  }, 5 * 60_000);
  reconcileTimer.unref?.();
}

export function stopPaymentWebhookWorker() {
  if (timer) clearInterval(timer);
  if (reconcileTimer) clearInterval(reconcileTimer);
  timer = null;
  reconcileTimer = null;
}
