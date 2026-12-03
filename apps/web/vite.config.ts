import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
const localOrigin = 'http://127.0.0.1:5173';

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    host: '0.0.0.0',
    strictPort: true,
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
});
