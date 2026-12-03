import { createApp } from 'vue';
import App from '@/App.vue';
import { DEMO_MODE } from '@/demo/flag';
import { installDemoApi } from '@/demo/api';
import './style.css';

// No build de demonstração a API real é substituída por dados fictícios locais.
// Fora dele, este import resolve para um stub vazio (vite.config.ts) e o mock não entra no bundle.
if (DEMO_MODE) installDemoApi();

createApp(App).mount('#app');

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
