// Modo demonstração: build estático para vitrine (Vercel/GitHub Pages) sem API real.
// VITE_DEMO=true no ambiente de build ativa o mock de src/demo/api.ts.
// Em qualquer outro build esta constante vira `false` e o código do mock é removido.
export const DEMO_MODE = __DEMO__;
