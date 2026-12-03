# Organização do frontend

- `src/App.vue`: estrutura, navegação e montagem das páginas. O ESLint limita este arquivo a 300 linhas de código.
- `src/config/pages.ts`: identificadores de páginas aceitos na navegação por hash.
- `src/pages/`: um componente `.vue` para cada página, inclusive o login.
- `src/components/`: componentes reutilizáveis ou seções maiores, agrupados por área (`inbox`, `knowledge`, `settings`).
- `src/composables/`: estado e ações compartilhados entre páginas; `appContext.ts` disponibiliza o controlador aos componentes.
- `src/constants/`: dados constantes da interface.

Use o alias `@/` para importar arquivos dentro de `src`. Execute `npm run lint:fix` na raiz para aplicar a formatação e `npm run lint` para verificá-la.
