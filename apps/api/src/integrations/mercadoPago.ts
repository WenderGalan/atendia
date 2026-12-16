import { createHmac } from 'node:crypto';
import { config } from '../config.js';
import { safeEqual } from '../utils/security.js';

const API_URL = 'https://api.mercadopago.com';

export type MercadoPagoCredentials = {
  accessToken: string;
  webhookSecret: string;
};

export type MercadoPagoConnectionLike = MercadoPagoCredentials & { _id: unknown };

export type MercadoPagoAccount = {
  id: string;
  label: string;
  environment: 'test' | 'production';
};

export type MercadoPagoPaymentResource = {
  id: number | string;
  status: string;
  status_detail?: string;
  transaction_amount: number;
  transaction_amount_refunded?: number;
  currency_id: string;
  external_reference?: string;
  collector_id?: number | string;
  date_created?: string;
  date_approved?: string | null;
  date_last_updated?: string;
  payment_method_id?: string;
  payment_type_id?: string;
};

export class MercadoPagoError extends Error {
  status: number;
  retriable: boolean;

  constructor(message: string, status = 502, retriable = true) {
    super(message);
    this.name = 'MercadoPagoError';
    this.status = status;
    this.retriable = retriable;
  }
}

export function mercadoPagoEnvironment(token: string, accountLabel = ''): 'test' | 'production' {
  return token.trim().startsWith('TEST-') || /^TESTUSER/i.test(accountLabel.trim())
    ? 'test'
    : 'production';
}

export function mercadoPagoConnectionIsTest(
  connection: { environment?: string | null; accountLabel?: string | null } | null | undefined,
) {
  return (
    !!connection &&
    (connection.environment === 'test' || /^TESTUSER/i.test(connection.accountLabel || ''))
  );
}

export function mercadoPagoWebhookUrl(connectionId: string, publicApiUrl = config.PUBLIC_API_URL) {
  const base = String(publicApiUrl || '')
    .trim()
    .replace(/\/+$/, '');
  return base ? `${base}/api/webhooks/mercado-pago/${encodeURIComponent(connectionId)}` : '';
}

export function mercadoPagoManifest(dataId: string, requestId: string, ts: string) {
  return `id:${String(dataId).toLowerCase()};request-id:${requestId};ts:${ts};`;
}

export function mercadoPagoSignature(
  secret: string,
  dataId: string,
  requestId: string,
  ts: string,
) {
  return createHmac('sha256', secret)
    .update(mercadoPagoManifest(dataId, requestId, ts))
    .digest('hex');
}

export function verifyMercadoPagoSignature(input: {
  secret: string;
  signature: string | null | undefined;
  requestId: string | null | undefined;
  dataId: string;
  ts: string;
}) {
  if (!input.secret || !input.signature || !input.requestId || !input.dataId || !input.ts)
    return false;
  const expected = mercadoPagoSignature(input.secret, input.dataId, input.requestId, input.ts);
  const received = input.signature
    .split(',')
    .map((part) => part.trim().split('='))
    .find(([key]) => key === 'v1')?.[1];
  return !!received && safeEqual(received.toLowerCase(), expected);
}

export function mercadoPagoSignatureParts(signature: string | null | undefined) {
  const parts = new Map<string, string>();
  for (const part of String(signature || '').split(',')) {
    const [key, ...rest] = part.trim().split('=');
    if (key && rest.length) parts.set(key.trim(), rest.join('=').trim());
  }
  return { signature: parts.get('v1') || '', ts: parts.get('ts') || '' };
}

function providerFailure(response: Response, fallback: string): MercadoPagoError {
  if (response.status === 401 || response.status === 403)
    return new MercadoPagoError(
      'Não foi possível autenticar no Mercado Pago. Confira o Access Token.',
      401,
      true,
    );
  if (response.status === 429)
    return new MercadoPagoError(
      'O Mercado Pago está limitando solicitações. Tente novamente em instantes.',
      429,
      true,
    );
  if (response.status === 404)
    return new MercadoPagoError('O Mercado Pago não encontrou este pagamento.', 404, false);
  if (response.status === 400 || response.status === 422)
    return new MercadoPagoError(
      'O Mercado Pago não aceitou os dados da cobrança. Confira os dados da conta e tente novamente.',
      400,
      false,
    );
  return new MercadoPagoError(fallback, 502, true);
}

async function requestMercadoPago(
  path: string,
  token: string,
  init: RequestInit = {},
  fallback = 'Não foi possível falar com o Mercado Pago agora. Tente novamente.',
) {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers || {}),
      },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    if ((error as Error)?.name === 'TimeoutError' || (error as Error)?.name === 'AbortError')
      throw new MercadoPagoError('O Mercado Pago demorou para responder. Tente novamente.', 504);
    throw new MercadoPagoError('Não foi possível conectar ao Mercado Pago agora.', 502);
  }
  if (!response.ok) throw providerFailure(response, fallback);
  try {
    return (await response.json()) as any;
  } catch {
    throw new MercadoPagoError('O Mercado Pago devolveu uma resposta inesperada.', 502);
  }
}

export async function validateMercadoPagoToken(token: string): Promise<MercadoPagoAccount> {
  if (!token.trim())
    throw new MercadoPagoError('Informe o Access Token do Mercado Pago.', 400, false);
  const data = await requestMercadoPago(
    '/users/me',
    token.trim(),
    {},
    'Não foi possível validar a conexão com o Mercado Pago.',
  );
  if (!data?.id)
    throw new MercadoPagoError(
      'O Mercado Pago não identificou a conta desta credencial.',
      400,
      false,
    );
  const label = String(data.nickname || data.first_name || 'Conta Mercado Pago').trim();
  const normalizedLabel = label.replace(/\s+/g, ' ').slice(0, 120);
  return {
    id: String(data.id),
    label: normalizedLabel,
    environment: mercadoPagoEnvironment(token, normalizedLabel),
  };
}

export async function createMercadoPagoPreference(
  credentials: MercadoPagoCredentials,
  input: {
    connectionId: string;
    paymentId: string;
    orderId: string;
    orderNumber?: number | null;
    title: string;
    amountCents: number;
    expiresAt: Date;
    idempotencyKey: string;
    publicApiUrl?: string;
  },
) {
  const token = credentials.accessToken.trim();
  const notificationUrl = mercadoPagoWebhookUrl(input.connectionId, input.publicApiUrl);
  if (!token || !notificationUrl)
    throw new MercadoPagoError(
      'Configure o Access Token e a URL pública da API antes de gerar uma cobrança.',
      409,
      false,
    );
  const now = new Date();
  const data = await requestMercadoPago(
    '/checkout/preferences',
    token,
    {
      method: 'POST',
      headers: { 'X-Idempotency-Key': input.idempotencyKey },
      body: JSON.stringify({
        items: [
          {
            id: input.paymentId,
            title: input.title.slice(0, 120),
            quantity: 1,
            currency_id: 'BRL',
            unit_price: Math.round(input.amountCents) / 100,
          },
        ],
        external_reference: input.paymentId,
        notification_url: notificationUrl,
        expires: true,
        expiration_date_from: now.toISOString(),
        expiration_date_to: input.expiresAt.toISOString(),
        metadata: {
          payment_id: input.paymentId,
          order_id: input.orderId,
          order_number: input.orderNumber || '',
        },
      }),
    },
    'Não foi possível gerar o link de pagamento agora. Tente novamente.',
  );
  const checkoutUrl = data?.init_point || data?.sandbox_init_point;
  if (!data?.id || !checkoutUrl)
    throw new MercadoPagoError('O Mercado Pago não devolveu um link de pagamento válido.', 502);
  return { preferenceId: String(data.id), checkoutUrl: String(checkoutUrl) };
}

/** Encerramento best-effort de um link que ainda não venceu. */
export async function closeMercadoPagoPreference(credentials: MercadoPagoCredentials, id: string) {
  const now = Date.now();
  await requestMercadoPago(
    `/checkout/preferences/${encodeURIComponent(id)}`,
    credentials.accessToken.trim(),
    {
      method: 'PUT',
      body: JSON.stringify({
        expires: true,
        expiration_date_from: new Date(now - 60_000).toISOString(),
        expiration_date_to: new Date(now + 1000).toISOString(),
      }),
    },
    'Não foi possível encerrar o link de pagamento agora.',
  );
}

export async function getMercadoPagoPayment(token: string, paymentId: string) {
  if (!token.trim() || !paymentId.trim())
    throw new MercadoPagoError('Não foi possível consultar o pagamento.', 400, false);
  return (await requestMercadoPago(
    `/v1/payments/${encodeURIComponent(paymentId)}`,
    token.trim(),
    {},
    'Não foi possível consultar o pagamento no Mercado Pago agora.',
  )) as MercadoPagoPaymentResource;
}

export async function searchMercadoPagoPayments(token: string, externalReference: string) {
  const query = new URLSearchParams({
    external_reference: externalReference,
    sort: 'date_created',
    criteria: 'desc',
    limit: '50',
  });
  const data = await requestMercadoPago(
    `/v1/payments/search?${query.toString()}`,
    token.trim(),
    {},
    'Não foi possível consultar os pagamentos no Mercado Pago agora.',
  );
  return Array.isArray(data?.results) ? (data.results as MercadoPagoPaymentResource[]) : [];
}
