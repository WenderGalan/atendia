import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
const webRoot = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const src = fileURLToPath(new URL('./src', import.meta.url));
const defaultPort = 5173;

function resolvePort(value: string | undefined) {
  if (!value) return defaultPort;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`WEB_PORT inválido: "${value}". Use um número entre 1 e 65535.`);
  }
  return port;
}

export default defineConfig(({ mode }) => {
  // O .env fica na raiz do monorepo e é compartilhado com a API.
  const env = loadEnv(mode, repoRoot, '');
  // VITE_DEMO=true monta a vitrine sem API real: `@/demo/api` passa a servir dados fictícios.
  // Sem a variável, o mesmo import resolve para um stub vazio e o mock fica fora do bundle.
  const demo = env.VITE_DEMO === 'true';
  // WEB_PORT permite trocar a porta do painel; WEB_ORIGIN da API precisa usar a mesma origem.
  const port = resolvePort(env.WEB_PORT);
  const localOrigin = `http://127.0.0.1:${port}`;
  return {
    define: { __DEMO__: JSON.stringify(demo) },
    envDir: repoRoot,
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
      port,
      allowedHosts: ['.ngrok-free.app', '3710-170-83-99-155.ngrok-free.app'],
    },
    server: {
      port,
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
