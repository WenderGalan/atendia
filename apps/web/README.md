# Organização do frontend

- `src/App.vue`: estrutura, navegação e montagem das páginas. O ESLint limita este arquivo a 300 linhas de código.
- `src/config/pages.ts`: identificadores de páginas aceitos na navegação por hash.
- `src/pages/`: um componente `.vue` para cada página, inclusive o login.
- `src/components/`: componentes reutilizáveis ou seções maiores, agrupados por área (`inbox`, `knowledge`, `settings`).
- `src/composables/`: estado e ações compartilhados entre páginas; `appContext.ts` disponibiliza o controlador aos componentes.
- `src/constants/`: dados constantes da interface.
- `src/demo/`: mock da API usado só no build de demonstração (`api.ts` roteia, `data.ts` guarda as fixtures).

Use o alias `@/` para importar arquivos dentro de `src`. Execute `npm run lint:fix` na raiz para aplicar a formatação e `npm run lint` para verificá-la.

## Modo demonstração (vitrine)

O build de demonstração serve o painel sem API, MongoDB ou WhatsApp. Com `VITE_DEMO=true`, `src/demo/api.ts` intercepta `/api/*` no navegador e responde no mesmo formato da API, usando os dados fictícios de `src/demo/data.ts`. O estado vive em memória e volta ao início ao recarregar a página.

```sh
VITE_DEMO=true npm run dev:web
VITE_DEMO=true npm run build -w @atendia/web
```

O `vercel.json` da raiz já usa esse comando no deploy de vitrine.

Sem a variável, `vite.config.ts` troca o import `@/demo/api` por `src/demo/disabled.ts` e nenhum dado de demonstração entra no bundle de produção. No modo demo:

- o login aceita qualquer usuário e senha, com aviso na tela de que os dados são fictícios;
- o WebSocket é ignorado (`connectWs` retorna sem abrir conexão), então a lista se atualiza por REST;
- as notificações push ficam desativadas e a central explica isso;
- nenhuma chave, `.env` ou serviço externo é necessário.

Ao alterar rotas, campos ou formatos consumidos pelo painel, atualize `src/demo/api.ts` e `src/demo/data.ts` no mesmo trabalho — a regra está em `AGENTS.md`.
