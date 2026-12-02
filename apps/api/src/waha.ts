import { config } from './config.js';
export type WahaMessage = {
  id?: string;
  chatId?: string;
  from?: string;
  fromMe?: boolean;
  body?: string;
  type?: string;
  timestamp?: number;
  hasMedia?: boolean;
  media?: { url?: string; mimetype?: string };
  _data?: Record<string, unknown>;
  quotedMsg?: { id?: string; chatId?: string };
  replyTo?: { id?: string; chatId?: string } | string;
};
export function privateChat(id: string) {
  return /@c\.us$/.test(id);
}
async function request(path: string, method = 'GET', body?: unknown, accept = 'application/json') {
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(`${config.WAHA_URL}${path}`, {
      method,
      headers: {
        'X-Api-Key': config.WAHA_API_KEY,
        Accept: accept,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(25000),
    });
    if (response.status === 429 && method === 'GET' && attempt < 2) {
      const seconds = Number(response.headers.get('retry-after'));
      await new Promise((resolve) =>
        setTimeout(
          resolve,
          Math.min(
            Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 1500 * (attempt + 1),
            8000,
          ),
        ),
      );
      continue;
    }
    if (!response.ok) throw new Error(`WAHA ${response.status}`);
    return accept === 'image/png'
      ? Buffer.from(await response.arrayBuffer())
      : response.status === 204 || method === 'DELETE'
        ? {}
        : response.json();
  }
  throw new Error('WAHA 429');
}
export const waha = {
  getSession: (name: string) => request(`/api/sessions/${encodeURIComponent(name)}`),
  createSession: (name: string) =>
    request('/api/sessions', 'POST', {
      name,
      start: false,
      config: {
        webhooks: [
          {
            url:
              config.WAHA_WEBHOOK_URL ||
              `http://host.docker.internal:${config.API_PORT}/api/webhooks/waha`,
            customHeaders: [
              { name: 'X-Atendia-Webhook-Secret', value: config.WAHA_WEBHOOK_SECRET },
            ],
            events: ['message.any', 'session.status'],
          },
        ],
      },
    }),
  start: (name: string) => request(`/api/sessions/${encodeURIComponent(name)}/start`, 'POST'),
  restart: (name: string) => request(`/api/sessions/${encodeURIComponent(name)}/restart`, 'POST'),
  stop: (name: string) => request(`/api/sessions/${encodeURIComponent(name)}/stop`, 'POST'),
  logout: (name: string) => request(`/api/sessions/${encodeURIComponent(name)}/logout`, 'POST'),
  deleteSession: (name: string) => request(`/api/sessions/${encodeURIComponent(name)}`, 'DELETE'),
  requestCode: (name: string, phoneNumber: string) =>
    request(`/api/${encodeURIComponent(name)}/auth/request-code`, 'POST', {
      phoneNumber,
    }) as Promise<{ code: string }>,
  qr: (name: string) =>
    request(`/api/${encodeURIComponent(name)}/auth/qr`, 'GET', undefined, 'image/png'),
  chats: (name: string, limit = 100, offset = 0) =>
    request(
      `/api/${encodeURIComponent(name)}/chats/overview?limit=${limit}&offset=${offset}`,
    ) as Promise<any[]>,
  messages: (name: string, chatId: string, limit = 30, offset = 0) =>
    request(
      `/api/${encodeURIComponent(name)}/chats/${encodeURIComponent(chatId)}/messages?limit=${limit}&offset=${offset}`,
    ) as Promise<WahaMessage[]>,
  sendText: (name: string, chatId: string, text: string) =>
    request('/api/sendText', 'POST', { session: name, chatId, text }) as Promise<WahaMessage>,
  media: async (url: string, maxBytes = 25 * 1024 * 1024) => {
    const source = new URL(url, config.WAHA_URL);
    const target = new URL(config.WAHA_URL);
    if (
      !['http:', 'https:'].includes(source.protocol) ||
      !source.pathname.startsWith('/api/files/')
    )
      throw new Error('URL de mídia inválida');
    target.pathname = source.pathname;
    target.search = source.search;
    const response = await fetch(target, {
      headers: { 'X-Api-Key': config.WAHA_API_KEY },
      signal: AbortSignal.timeout(20000),
      redirect: 'error',
    });
    if (!response.ok) throw new Error(`WAHA media ${response.status}`);
    const length = Number(response.headers.get('content-length'));
    if (Number.isFinite(length) && length > maxBytes)
      throw new Error('Mídia excede o tamanho permitido');
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > maxBytes) throw new Error('Mídia excede o tamanho permitido');
    return { bytes, type: response.headers.get('content-type') || 'application/octet-stream' };
  },
};
