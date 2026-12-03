// Substituto do mock no build normal (sem VITE_DEMO).
// vite.config.ts troca `@/demo/api` por este arquivo, então nenhum dado fictício
// entra no bundle de produção.
export function installDemoApi() {}
