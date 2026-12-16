import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createMercadoPagoPreference,
  mercadoPagoConnectionIsTest,
  mercadoPagoSignature,
  mercadoPagoWebhookUrl,
  validateMercadoPagoToken,
  verifyMercadoPagoSignature,
} from '../../src/integrations/mercadoPago.js';

afterEach(() => vi.unstubAllGlobals());

describe('cliente Mercado Pago', () => {
  it('identifica o ambiente de teste pela conexão e pelo usuário de teste', () => {
    expect(mercadoPagoConnectionIsTest({ environment: 'test', accountLabel: 'Loja' })).toBe(true);
    expect(
      mercadoPagoConnectionIsTest({ environment: 'production', accountLabel: 'TESTUSER123' }),
    ).toBe(true);
    expect(
      mercadoPagoConnectionIsTest({ environment: 'production', accountLabel: 'Loja Real' }),
    ).toBe(false);
    expect(mercadoPagoConnectionIsTest(null)).toBe(false);
  });

  it('valida o token sem devolver o segredo', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ id: 42, nickname: 'Loja Exemplo' }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetch);
    const account = await validateMercadoPagoToken('TEST-token-secreto');
    expect(account).toEqual({ id: '42', label: 'Loja Exemplo', environment: 'test' });
    expect(String(fetch.mock.calls[0][1]?.headers?.Authorization)).toContain('Bearer TEST-');
  });

  it('traduz falha de autenticação sem copiar a resposta do provedor', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('detalhe interno', { status: 401 })),
    );
    await expect(validateMercadoPagoToken('token')).rejects.toThrow(
      'Não foi possível autenticar no Mercado Pago',
    );
  });

  it('cria preferência com valor em centavos, referência, prazo e webhook da conexão', async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'pref-1',
          init_point: 'https://mp.example/checkout',
          sandbox_init_point: 'https://sandbox.example/checkout',
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetch);
    const expiresAt = new Date(Date.now() + 60_000);
    const result = await createMercadoPagoPreference(
      { accessToken: 'TEST-token', webhookSecret: 'segredo' },
      {
        connectionId: 'connection-1',
        paymentId: 'payment-1',
        orderId: 'order-1',
        title: 'Pedido #42',
        amountCents: 13500,
        expiresAt,
        idempotencyKey: 'payment-1-link-1',
        publicApiUrl: 'https://api.example.com',
      },
    );
    const init = fetch.mock.calls[0][1] as RequestInit;
    const body = JSON.parse(String(init.body));
    expect(init.headers).toMatchObject({ 'X-Idempotency-Key': 'payment-1-link-1' });
    expect(body.items[0].unit_price).toBe(135);
    expect(body.external_reference).toBe('payment-1');
    expect(body.notification_url).toBe(
      'https://api.example.com/api/webhooks/mercado-pago/connection-1',
    );
    expect(body.expiration_date_to).toBe(expiresAt.toISOString());
    expect(result).toEqual({
      preferenceId: 'pref-1',
      checkoutUrl: 'https://mp.example/checkout',
    });
  });

  it('identifica a conta de teste do Checkout Pro mesmo com token APP_USR', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ id: 7, nickname: 'TESTUSER123' }), { status: 200 }),
        ),
    );
    const account = await validateMercadoPagoToken('APP_USR-token-de-teste');
    expect(account.environment).toBe('test');
  });

  it('confere a assinatura com data id, request id e timestamp', () => {
    const signature = mercadoPagoSignature('segredo', '123', 'req-1', '1700000000');
    expect(
      verifyMercadoPagoSignature({
        secret: 'segredo',
        signature: `ts=1700000000,v1=${signature}`,
        requestId: 'req-1',
        dataId: '123',
        ts: '1700000000',
      }),
    ).toBe(true);
    expect(
      verifyMercadoPagoSignature({
        secret: 'outro',
        signature,
        requestId: 'req-1',
        dataId: '123',
        ts: '1700000000',
      }),
    ).toBe(false);
  });

  it('exige URL pública para montar o webhook', () => {
    expect(mercadoPagoWebhookUrl('connection-1', 'https://api.example.com/')).toBe(
      'https://api.example.com/api/webhooks/mercado-pago/connection-1',
    );
    expect(mercadoPagoWebhookUrl('connection-1', '')).toBe('');
  });
});
