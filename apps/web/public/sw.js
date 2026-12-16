const CACHE = 'atendia-shell-v12';
const SHELL = [
  '/',
  '/favicon-64.png',
  '/logo-ui.png',
  '/pwa-192.png',
  '/pwa-512.png',
  '/manifest.webmanifest',
  '/theme-init.js',
];
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      ),
  );
  self.clients.claim();
});
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'AtendIA', body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'AtendIA', {
      body: data.body || 'Nova notificação disponível.',
      icon: '/pwa-192.png',
      badge: '/favicon-64.png',
      tag: data.tag,
      renotify: !!data.tag,
      data: {
        url: data.url || '/#inbox',
        chatId: data.chatId || '',
      },
    }),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const target = new URL(data.url || '/#inbox', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const sameOrigin = clients.filter((client) => {
        try {
          return new URL(client.url).origin === self.location.origin;
        } catch {
          return false;
        }
      });
      const client =
        sameOrigin.find((item) => item.focused) ||
        sameOrigin.find((item) => item.visibilityState === 'visible') ||
        sameOrigin[0];
      if (!client) {
        await self.clients.openWindow(target);
        return;
      }
      const handled = await notifyClient(client, target, data.chatId || '');
      if (!handled) {
        try {
          await client.navigate(target);
        } catch {
          // A navegação falhou; ainda assim focamos a janela existente.
        }
      }
      try {
        await client.focus();
      } catch {
        // Alguns navegadores só permitem focar a janela pelo próprio usuário.
      }
    })(),
  );
});

function notifyClient(client, target, chatId) {
  return new Promise((resolve) => {
    if (typeof MessageChannel === 'undefined') {
      resolve(false);
      return;
    }
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(false), 500);
    channel.port1.onmessage = () => {
      clearTimeout(timer);
      resolve(true);
    };
    try {
      client.postMessage({ type: 'open-notification', url: target, chatId }, [channel.port2]);
    } catch {
      clearTimeout(timer);
      resolve(false);
    }
  });
}
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (
    request.method !== 'GET' ||
    new URL(request.url).origin !== self.location.origin ||
    new URL(request.url).pathname.startsWith('/api/') ||
    new URL(request.url).pathname === '/ws'
  )
    return;
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put('/', copy));
          }
          return response;
        })
        .catch(() => caches.match('/')),
    );
    return;
  }
  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        }),
    ),
  );
});
