import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cancelUberDelivery,
  clearUberTokenCache,
  createUberDelivery,
  DeliveryProviderError,
  getUberDelivery,
  isUberAddressComplete,
  isUberConfigured,
  quoteUberDelivery,
  toUberAddress,
} from '../../src/delivery/uberDirect.js';
import type { OrderAddress } from '../../src/services/orders.js';

const pickup: OrderAddress = {
  street: 'Rua da Loja',
  number: '10',
  complement: '',
  neighborhood: 'Centro',
  city: 'Campo Grande',
  state: 'MS',
  postalCode: '79000-000',
  reference: '',
};
const dropoff: OrderAddress = {
  street: 'Rua do Cliente',
  number: '20',
  complement: '',
  neighborhood: 'Jardim',
  city: 'Campo Grande',
  state: 'MS',
  postalCode: '79000-000',
  reference: '',
};
const settings = {
  uberCustomerId: 'customer-1',
  uberClientId: 'client-1',
  uberClientSecret: 'secret-1',
};

afterEach(() => {
  clearUberTokenCache();
  vi.unstubAllGlobals();
});

describe('Uber Direct', () => {
  it('exige credenciais e endereço Uber completo', () => {
    expect(isUberConfigured(settings)).toBe(true);
    expect(isUberConfigured({ ...settings, uberClientSecret: '' })).toBe(false);
    expect(isUberAddressComplete(pickup)).toBe(true);
    expect(isUberAddressComplete({ ...pickup, number: '' })).toBe(false);
    expect(isUberAddressComplete({ ...pickup, state: '' })).toBe(true);
    expect(isUberAddressComplete({ ...pickup, postalCode: '' })).toBe(false);
  });

  it('monta o endereço estruturado com UF real, CEP e complemento separado', () => {
    const address = {
      ...dropoff,
      state: 'ba',
      postalCode: '40000-000',
      complement: 'Apto 52',
      reference: 'Portão azul',
    };
    expect(JSON.parse(toUberAddress(address))).toEqual({
      street_address: ['Rua do Cliente, 20', 'Apto 52', 'Jardim'],
      city: 'Campo Grande',
      state: 'BA',
      zip_code: '40000000',
      country: 'BR',
    });
    expect(JSON.parse(toUberAddress({ ...address, state: '' })).state).toBe('MS');
  });

  it('autentica e normaliza a cotação', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'token-1', expires_in: 3600 }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'quote-1',
            fee: 1250,
            currency: 'brl',
            dropoff_eta: new Date(Date.now() + 20 * 60_000).toISOString(),
            expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);
    const quote = await quoteUberDelivery(settings, pickup, dropoff);
    expect(quote).toMatchObject({
      provider: 'uber',
      externalId: 'quote-1',
      feeCents: 1250,
      currency: 'BRL',
    });
    const quoteBody = JSON.parse(String(fetchMock.mock.calls[1][1].body));
    expect(typeof quoteBody.pickup_address).toBe('string');
    expect(JSON.parse(quoteBody.pickup_address).city).toBe('Campo Grande');
    expect(quote.etaMinutes).toBeGreaterThanOrEqual(19);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [authUrl, authOptions] = fetchMock.mock.calls[0];
    expect(authUrl).toBe('https://auth.uber.com/oauth/v2/token');
    expect(String(authOptions.body)).toContain('scope=eats.deliveries');
    const [quoteUrl, quoteOptions] = fetchMock.mock.calls[1];
    expect(quoteUrl).toContain('/customers/customer-1/delivery_quotes');
    expect(JSON.parse(String(quoteOptions.body))).toMatchObject({
      pickup_address: expect.stringContaining('Rua da Loja'),
      dropoff_address: expect.stringContaining('Rua do Cliente'),
    });
  });

  it('reaproveita o token em cache', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'token-cache', expires_in: 3600 }), {
          status: 200,
        }),
      )
      .mockImplementation(
        async () =>
          new Response(JSON.stringify({ id: 'q', fee: 500, currency: 'BRL' }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetchMock);
    await quoteUberDelivery(settings, pickup, dropoff);
    await quoteUberDelivery(settings, pickup, dropoff);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('solicita a entrega e normaliza o status', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'token-delivery', expires_in: 3600 }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'delivery-1',
            status: 'pickup',
            tracking_url: 'https://track/1',
            courier: { name: 'João', phone_number: '+55 67 99999-0000' },
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);
    const result = await createUberDelivery(
      { ...settings, uberClientId: 'client-delivery', uberTestMode: true },
      'quote-1',
      { name: 'Loja', phone: '+55 67 99999-0000', address: pickup },
      { name: 'Cliente', phone: '+55 67 98112-1278', address: dropoff },
      [{ description: 'Ração', quantity: '2', weightKg: 10 }],
    );
    expect(result).toMatchObject({
      externalId: 'delivery-1',
      status: 'pickup',
      trackingUrl: 'https://track/1',
      courierName: 'João',
    });
    const [url, options] = fetchMock.mock.calls[1];
    expect(url).toContain('/customers/customer-1/deliveries');
    const body = JSON.parse(String(options.body));
    expect(body).toMatchObject({
      quote_id: 'quote-1',
      pickup_name: 'Loja',
      pickup_phone_number: '+5567999990000',
      dropoff_name: 'Cliente',
      dropoff_phone_number: '+5567981121278',
      manifest_items: [{ name: 'Ração', quantity: 2, weight: 10000 }],
      test_specifications: { robo_courier_specification: { mode: 'auto' } },
    });
    expect(typeof body.pickup_address).toBe('string');
    expect(typeof body.dropoff_address).toBe('string');
    expect(JSON.parse(body.pickup_address).city).toBe('Campo Grande');
    expect(body.dropoff_notes).toBeUndefined();
    expect(body).not.toHaveProperty('manifest');
  });

  it('cancela a entrega e normaliza o status', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'token-cancel', expires_in: 3600 }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'delivery-cancel', status: 'canceled' }), {
          status: 200,
        }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const result = await cancelUberDelivery(
      { ...settings, uberClientId: 'client-cancel' },
      'delivery-cancel',
    );
    expect(result.status).toBe('canceled');
    expect(fetchMock.mock.calls[1][0]).toContain('/deliveries/delivery-cancel/cancel');
  });

  it('consulta a entrega e normaliza em rota', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'token-get', expires_in: 3600 }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'delivery-2', status: 'dropoff' }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const result = await getUberDelivery({ ...settings, uberClientId: 'client-get' }, 'delivery-2');
    expect(result.status).toBe('in_transit');
    expect(fetchMock.mock.calls[1][0]).toContain('/deliveries/delivery-2');
  });

  it('mostra o motivo quando a Uber recusa o endereço', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'token-error', expires_in: 3600 }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Address is invalid' }), { status: 422 }),
      );
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      quoteUberDelivery({ ...settings, uberClientId: 'client-error' }, pickup, dropoff),
    ).rejects.toThrow(/endereço|Uber/i);
  });

  it('recusa a cotação sem UF e CEP antes de chamar a Uber', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      quoteUberDelivery(settings, { ...pickup, postalCode: '' }, dropoff),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      quoteUberDelivery(settings, pickup, { ...dropoff, postalCode: '' }),
    ).rejects.toMatchObject({ status: 400 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('envia a referência como observação da entrega, fora do endereço', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'token-notes', expires_in: 3600 }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'delivery-notes', status: 'requested' }), {
          status: 200,
        }),
      );
    vi.stubGlobal('fetch', fetchMock);
    await createUberDelivery(
      { ...settings, uberClientId: 'client-notes' },
      'quote-notes',
      { name: 'Loja', phone: '+55 67 99999-0000', address: pickup },
      {
        name: 'Cliente',
        phone: '+55 67 98112-1278',
        address: { ...dropoff, reference: 'Portão azul' },
      },
      [{ description: 'Ração', quantity: '1' }],
    );
    const body = JSON.parse(String(fetchMock.mock.calls[1][1].body));
    expect(body.dropoff_notes).toBe('Portão azul');
    expect(JSON.parse(body.dropoff_address).street_address).not.toContain('Portão azul');
  });

  it('traduz erro de CEP da Uber para uma mensagem clara', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'token-postal', expires_in: 3600 }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            message: 'Invalid postal_code',
            metadata: { param_details: 'dropoff_address.zip_code' },
          }),
          { status: 422 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      quoteUberDelivery({ ...settings, uberClientId: 'client-postal' }, pickup, dropoff),
    ).rejects.toThrow(/CEP/i);
  });

  it('traduz falha de autenticação', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 401 })),
    );
    await expect(quoteUberDelivery(settings, pickup, dropoff)).rejects.toMatchObject({
      status: 401,
    });
  });

  it('rejeita cotação sem id ou valor', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'token', expires_in: 3600 }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ fee: 1000, currency: 'BRL' }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetchMock);
    await expect(quoteUberDelivery(settings, pickup, dropoff)).rejects.toBeInstanceOf(
      DeliveryProviderError,
    );
  });
});
