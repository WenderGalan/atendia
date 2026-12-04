import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
const localOrigin = 'http://127.0.0.1:5173';
const root = fileURLToPath(new URL('.', import.meta.url));
const src = fileURLToPath(new URL('./src', import.meta.url));

export default defineConfig(({ mode }) => {
  // VITE_DEMO=true monta a vitrine sem API real: `@/demo/api` passa a servir dados fictícios.
  // Sem a variável, o mesmo import resolve para um stub vazio e o mock fica fora do bundle.
  const demo = loadEnv(mode, root, 'VITE_').VITE_DEMO === 'true';
  return {
    define: { __DEMO__: JSON.stringify(demo) },
    plugins: [vue(), tailwindcss()],
    resolve: {
      alias: [
        ...(demo
          ? []
          : [
              {
                find: /^@\/demo\/api$/,
                replacement: fileURLToPath(new URL('./src/demo/disabled.ts', import.meta.url)),
              },
            ]),
        { find: '@', replacement: src },
      ],
    },
    preview: {
      allowedHosts: ['.ngrok-free.app', '3710-170-83-99-155.ngrok-free.app'],
    },
    server: {
      // '::' aceita IPv4 e IPv6. Com '0.0.0.0' o servidor só escuta IPv4 e,
      // no macOS, `localhost` resolve primeiro para ::1 — alguns navegadores
      // não fazem fallback e mostram "não foi possível conectar".
      host: '::',
      strictPort: true,
      allowedHosts: ['.ngrok-free.app', '3710-170-83-99-155.ngrok-free.app'],
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:8787',
          configure(proxy) {
            proxy.on('proxyReq', (request) => request.setHeader('origin', localOrigin));
          },
        },
        '/ws': {
          target: 'ws://127.0.0.1:8787',
          ws: true,
          configure(proxy) {
            proxy.on('proxyReqWs', (request) => request.setHeader('origin', localOrigin));
          },
        },
      },
    },
  };
});
