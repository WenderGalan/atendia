import { hasUberAddress, type DeliveryQuote, type OrderAddress } from '../services/orders.js';

export type UberCredentials = {
  uberCustomerId?: string;
  uberClientId?: string;
  uberClientSecret?: string;
  uberTestMode?: boolean;
};

export class DeliveryProviderError extends Error {
  status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = 'DeliveryProviderError';
    this.status = status;
  }
}

const tokenCache = new Map<string, { token: string; expiresAt: number }>();

export function clearUberTokenCache() {
  tokenCache.clear();
}

export function isUberConfigured(settings: UberCredentials) {
  return !!(
    String(settings.uberCustomerId || '').trim() &&
    String(settings.uberClientId || '').trim() &&
    String(settings.uberClientSecret || '').trim()
  );
}

export function isUberAddressComplete(address?: OrderAddress | null) {
  return hasUberAddress(address);
}

async function uberAccessToken(settings: UberCredentials) {
  const clientId = String(settings.uberClientId || '').trim();
  const clientSecret = String(settings.uberClientSecret || '').trim();
  const cached = tokenCache.get(clientId);
  if (cached && cached.expiresAt > Date.now() + 30_000) return cached.token;
  const response = await fetch('https://auth.uber.com/oauth/v2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'client_credentials',
      scope: 'eats.deliveries',
    }),
    signal: AbortSignal.timeout(15_000),
  }).catch((error) => {
    if ((error as Error)?.name === 'TimeoutError')
      throw new DeliveryProviderError('A Uber demorou para responder. Tente novamente.', 504);
    throw new DeliveryProviderError('Não foi possível conectar à Uber agora.', 502);
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403)
      throw new DeliveryProviderError(
        'Não foi possível autenticar na Uber. Confira as credenciais.',
        401,
      );
    if (response.status === 429)
      throw new DeliveryProviderError(
        'A Uber está limitando as cotações. Tente novamente em instantes.',
        429,
      );
    throw new DeliveryProviderError('A Uber não aceitou a autenticação agora.', 502);
  }
  const data = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token)
    throw new DeliveryProviderError('A Uber não retornou um token válido.', 502);
  const ttl = Math.max(60, Number(data.expires_in) || 3600);
  tokenCache.set(clientId, { token: data.access_token, expiresAt: Date.now() + ttl * 1000 });
  return data.access_token;
}

async function providerErrorMessage(response: Response, fallback: string) {
  const text = await response.text().catch(() => '');
  let detail = '';
  let paramDetails = '';
  try {
    const data = JSON.parse(text);
    paramDetails = String(data?.metadata?.param_details || '').trim();
    detail = String(
      data?.message ||
        data?.error?.message ||
        data?.error?.code ||
        (Array.isArray(data?.errors) ? data.errors[0]?.message : '') ||
        data?.error ||
        data?.detail ||
        '',
    ).trim();
  } catch {
    detail = text.trim();
  }
  detail = detail.replace(/\s+/g, ' ').slice(0, 200);
  const params = `${detail} ${paramDetails}`.toLowerCase();
  if (params.includes('postal') || params.includes('zip_code') || params.includes('zipcode'))
    return 'A Uber recusou o CEP. Confira o CEP e a UF do endereço.';
  if (/\bstate\b/.test(params)) return 'A Uber recusou a UF. Confira o estado (UF) do endereço.';
  if (params.includes('pickup_phone') || params.includes('dropoff_phone'))
    return 'A Uber recusou: confira os telefones de retirada e entrega.';
  if (params.includes('pickup_name') || params.includes('dropoff_name'))
    return 'A Uber recusou: informe os nomes de retirada e entrega.';
  if (params.includes('pickup_address') || params.includes('dropoff_address'))
    return 'A Uber recusou o endereço. Confira rua, número, bairro, cidade, UF e CEP.';
  if (params.includes('manifest_items'))
    return 'A Uber recusou o pacote. Confira a descrição, a quantidade e o peso.';
  const lower = detail.toLowerCase();
  if (/address|geocod|location|postal|route/.test(lower))
    return 'A Uber não localizou o endereço. Confira rua, número, bairro, cidade, UF e CEP.';
  if (/out of|coverage|area|region|unserviceable/.test(lower))
    return 'A Uber não atende essa região.';
  if (/quote|expired/.test(lower)) return 'A cotação expirou. Recalcule a entrega.';
  if (/weight|size|dimension|large|heavy|manifest/.test(lower))
    return 'A Uber recusou o pacote. Confira a descrição, a quantidade, o peso e as dimensões.';
  return fallback;
}

export async function quoteUberDelivery(
  settings: UberCredentials,
  pickup: OrderAddress,
  dropoff: OrderAddress,
): Promise<DeliveryQuote> {
  const customerId = String(settings.uberCustomerId || '').trim();
  if (!isUberConfigured(settings))
    throw new DeliveryProviderError('Configure as credenciais da Uber antes de cotar.', 409);
  if (!isUberAddressComplete(pickup))
    throw new DeliveryProviderError(
      'Complete o endereço da loja com CEP antes de cotar pela Uber.',
      409,
    );
  if (!isUberAddressComplete(dropoff))
    throw new DeliveryProviderError(
      'Informe o CEP do endereço de entrega para cotar pela Uber.',
      400,
    );
  const token = await uberAccessToken(settings);
  const response = await fetch(
    `https://api.uber.com/v1/customers/${encodeURIComponent(customerId)}/delivery_quotes`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        pickup_address: toUberAddress(pickup),
        dropoff_address: toUberAddress(dropoff),
      }),
      signal: AbortSignal.timeout(15_000),
    },
  ).catch((error) => {
    if ((error as Error)?.name === 'TimeoutError')
      throw new DeliveryProviderError(
        'A Uber demorou para calcular a entrega. Tente novamente.',
        504,
      );
    throw new DeliveryProviderError('Não foi possível calcular a entrega agora.', 502);
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403)
      throw new DeliveryProviderError(
        'A Uber não autorizou a cotação. Confira as credenciais.',
        401,
      );
    if (response.status === 429)
      throw new DeliveryProviderError(
        'A Uber está limitando as cotações. Tente novamente em instantes.',
        429,
      );
    if (response.status === 422 || response.status === 400)
      throw new DeliveryProviderError(
        await providerErrorMessage(
          response,
          'A Uber não aceitou o endereço informado. Confira rua, número, cidade e CEP.',
        ),
        400,
      );
    throw new DeliveryProviderError('A Uber não conseguiu calcular a entrega agora.', 502);
  }
  const data = (await response.json()) as {
    id?: string;
    fee?: number | string;
    currency?: string;
    dropoff_eta?: string;
    duration?: number;
    expires_at?: string;
  };
  const externalId = String(data.id || '');
  const feeCents = Number(data.fee);
  if (!externalId || !Number.isFinite(feeCents) || feeCents < 0)
    throw new DeliveryProviderError('A Uber retornou uma cotação inválida.', 502);
  let etaMinutes: number | undefined;
  if (data.dropoff_eta) {
    const eta = new Date(data.dropoff_eta).getTime();
    if (Number.isFinite(eta)) etaMinutes = Math.max(0, Math.ceil((eta - Date.now()) / 60_000));
  } else if (Number.isFinite(Number(data.duration))) {
    etaMinutes = Math.max(1, Math.round(Number(data.duration) / 60));
  }
  return {
    provider: 'uber',
    externalId,
    feeCents: Math.round(feeCents),
    currency: String(data.currency || 'BRL').toUpperCase(),
    etaMinutes,
    expiresAt: data.expires_at,
    quotedAt: new Date().toISOString(),
  };
}

export type UberDeliveryResult = {
  externalId: string;
  status: 'requested' | 'pending' | 'pickup' | 'in_transit' | 'delivered' | 'canceled';
  trackingUrl?: string;
  courierName?: string;
  courierPhone?: string;
  courierVehicle?: string;
  courierPlate?: string;
};

export function normalizeUberDeliveryStatus(raw: unknown): UberDeliveryResult['status'] {
  const status = String(raw || '').toLowerCase();
  if (status.includes('deliver')) return 'delivered';
  if (status.includes('cancel') || status.includes('return')) return 'canceled';
  if (
    status.includes('dropoff') ||
    status.includes('pickup_complete') ||
    status.includes('transit')
  )
    return 'in_transit';
  if (status.includes('pickup')) return 'pickup';
  if (status.includes('request')) return 'requested';
  return 'pending';
}

function normalizeUberDelivery(data: any): UberDeliveryResult {
  const externalId = String(data?.id || data?.delivery_id || '');
  if (!externalId) throw new DeliveryProviderError('A Uber retornou uma entrega inválida.', 502);
  const courier = data?.courier || {};
  return {
    externalId,
    status: normalizeUberDeliveryStatus(data?.status),
    trackingUrl: data?.tracking_url || data?.trackingUrl || undefined,
    courierName: courier?.name || undefined,
    courierPhone: courier?.phone_number || courier?.phone || undefined,
    courierVehicle:
      [courier?.vehicle_make, courier?.vehicle_model, courier?.vehicle_color]
        .filter(Boolean)
        .join(' ')
        .trim() ||
      courier?.vehicle_type ||
      undefined,
    courierPlate:
      courier?.vehicle_license_plate || courier?.license_plate || courier?.plate || undefined,
  };
}

export type DeliveryParty = {
  name: string;
  phone: string;
  address: OrderAddress;
};

export function toUberPhone(value: string) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  return digits.length >= 12 && digits.length <= 15 ? `+${digits}` : '';
}

export function toUberAddress(address: OrderAddress) {
  const line = [address.street, address.number].filter(Boolean).join(', ');
  const postalCode = String(address.postalCode || '').replace(/\D/g, '');
  return JSON.stringify({
    street_address: [line, address.complement, address.neighborhood].filter(Boolean),
    city: address.city,
    state:
      String(address.state || '')
        .trim()
        .toUpperCase() || 'MS',
    zip_code: postalCode,
    country: 'BR',
  });
}

export async function createUberDelivery(
  settings: UberCredentials,
  quoteId: string,
  pickup: DeliveryParty,
  dropoff: DeliveryParty,
  items: { description: string; quantity: string; weightKg?: number }[],
): Promise<UberDeliveryResult> {
  const customerId = String(settings.uberCustomerId || '').trim();
  if (!isUberConfigured(settings))
    throw new DeliveryProviderError(
      'Configure as credenciais da Uber antes de solicitar a entrega.',
      409,
    );
  if (!isUberAddressComplete(pickup.address) || !isUberAddressComplete(dropoff.address))
    throw new DeliveryProviderError(
      'Confira rua, número, cidade e CEP dos endereços de retirada e entrega.',
      400,
    );
  if (
    !pickup.name?.trim() ||
    !dropoff.name?.trim() ||
    !toUberPhone(pickup.phone) ||
    !toUberPhone(dropoff.phone)
  )
    throw new DeliveryProviderError(
      'Confira os nomes e telefones de retirada e entrega antes de solicitar.',
      400,
    );
  const token = await uberAccessToken(settings);
  const response = await fetch(
    `https://api.uber.com/v1/customers/${encodeURIComponent(customerId)}/deliveries`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        quote_id: quoteId,
        pickup_name: pickup.name.trim(),
        pickup_phone_number: toUberPhone(pickup.phone),
        pickup_address: toUberAddress(pickup.address),
        dropoff_name: dropoff.name.trim(),
        dropoff_phone_number: toUberPhone(dropoff.phone),
        dropoff_address: toUberAddress(dropoff.address),
        ...(String(dropoff.address.reference || '').trim()
          ? { dropoff_notes: String(dropoff.address.reference).trim().slice(0, 280) }
          : {}),
        ...(settings.uberTestMode
          ? { test_specifications: { robo_courier_specification: { mode: 'auto' } } }
          : {}),
        manifest_items: items.map((item) => ({
          name: item.description || 'Item',
          quantity: Math.max(1, Number.parseInt(item.quantity, 10) || 1),
          ...(item.weightKg ? { weight: Math.round(item.weightKg * 1000) } : {}),
        })),
      }),
      signal: AbortSignal.timeout(20_000),
    },
  ).catch((error) => {
    if ((error as Error)?.name === 'TimeoutError')
      throw new DeliveryProviderError(
        'A Uber demorou para solicitar a entrega. Tente novamente.',
        504,
      );
    throw new DeliveryProviderError('Não foi possível solicitar a entrega agora.', 502);
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403)
      throw new DeliveryProviderError(
        'A Uber não autorizou a solicitação. Confira as credenciais.',
        401,
      );
    if (response.status === 429)
      throw new DeliveryProviderError(
        'A Uber está limitando as solicitações. Tente novamente em instantes.',
        429,
      );
    if (response.status === 400 || response.status === 409 || response.status === 422)
      throw new DeliveryProviderError(
        await providerErrorMessage(
          response,
          'A Uber não aceitou a solicitação. Recalcule a cotação e confira os endereços.',
        ),
        400,
      );
    throw new DeliveryProviderError('A Uber não conseguiu solicitar a entrega agora.', 502);
  }
  return normalizeUberDelivery(await response.json());
}

export async function getUberDelivery(
  settings: UberCredentials,
  externalId: string,
): Promise<UberDeliveryResult> {
  const customerId = String(settings.uberCustomerId || '').trim();
  if (!isUberConfigured(settings))
    throw new DeliveryProviderError(
      'Configure as credenciais da Uber antes de acompanhar a entrega.',
      409,
    );
  const token = await uberAccessToken(settings);
  const response = await fetch(
    `https://api.uber.com/v1/customers/${encodeURIComponent(customerId)}/deliveries/${encodeURIComponent(externalId)}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
    },
  ).catch(() => {
    throw new DeliveryProviderError('Não foi possível consultar a entrega agora.', 502);
  });
  if (!response.ok) {
    if (response.status === 404)
      throw new DeliveryProviderError('Entrega não encontrada na Uber.', 404);
    if (response.status === 401 || response.status === 403)
      throw new DeliveryProviderError(
        'A Uber não autorizou a consulta. Confira as credenciais.',
        401,
      );
    throw new DeliveryProviderError('A Uber não conseguiu consultar a entrega agora.', 502);
  }
  return normalizeUberDelivery(await response.json());
}

export function deliveryStatusLabel(status: string) {
  return (
    (
      {
        requested: 'Solicitada',
        pending: 'Aguardando entregador',
        pickup: 'Coletando',
        in_transit: 'Em rota',
        delivered: 'Entregue',
        canceled: 'Cancelada',
      } as Record<string, string>
    )[status] || status
  );
}

export function applyUberDeliveryToOrder(
  order: any,
  result: UberDeliveryResult,
): { changed: boolean; deliveredNow: boolean; status: string } {
  const previous = String(order.delivery?.status || '');
  const now = new Date().toISOString();
  order.delivery = {
    ...(order.delivery || {}),
    provider: 'uber',
    externalId: result.externalId,
    status: result.status,
    trackingUrl: result.trackingUrl,
    courierName: result.courierName,
    courierPhone: result.courierPhone,
    courierVehicle: result.courierVehicle,
    courierPlate: result.courierPlate,
    requestedAt: order.delivery?.requestedAt || now,
    updatedAt: now,
    ...(result.status === 'delivered' ? { deliveredAt: now } : {}),
  };
  const deliveredNow = result.status === 'delivered' && previous !== 'delivered';
  if (deliveredNow && order.status !== 'COMPLETED') {
    order.status = 'COMPLETED';
    order.completedAt = new Date();
  }
  return { changed: previous !== result.status, deliveredNow, status: result.status };
}

export function deliveryStatusMessage(status: string) {
  return (
    (
      {
        pickup: 'A Uber está coletando seu pedido.',
        in_transit: 'Sua entrega saiu e está a caminho.',
        delivered: 'Sua entrega chegou! Seu pedido foi finalizado.',
        canceled: 'A entrega foi cancelada. A equipe vai continuar o atendimento.',
      } as Record<string, string>
    )[status] || ''
  );
}

export async function cancelUberDelivery(
  settings: UberCredentials,
  externalId: string,
): Promise<UberDeliveryResult> {
  const customerId = String(settings.uberCustomerId || '').trim();
  if (!isUberConfigured(settings))
    throw new DeliveryProviderError('Configure as credenciais da Uber antes de cancelar.', 409);
  const token = await uberAccessToken(settings);
  const response = await fetch(
    `https://api.uber.com/v1/customers/${encodeURIComponent(customerId)}/deliveries/${encodeURIComponent(externalId)}/cancel`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
    },
  ).catch(() => {
    throw new DeliveryProviderError('Não foi possível cancelar a entrega agora.', 502);
  });
  if (!response.ok) {
    if (response.status === 400)
      throw new DeliveryProviderError(
        await providerErrorMessage(response, 'A Uber não permite cancelar esta entrega agora.'),
        400,
      );
    if (response.status === 404)
      throw new DeliveryProviderError('Entrega não encontrada na Uber.', 404);
    throw new DeliveryProviderError('A Uber não conseguiu cancelar a entrega agora.', 502);
  }
  return normalizeUberDelivery(await response.json());
}
