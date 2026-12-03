# AGENTS.md

Guia para agentes que trabalham neste repositório. Siga estas regras antes de alterar código.

## Visão geral

AtendIA é uma central de atendimento via WhatsApp. Monorepo com npm workspaces:

- `apps/api`: Fastify + TypeScript + Mongoose, integração com WAHA e OpenRouter.
- `apps/web`: Vue 3 + Vite + Tailwind, PWA instalável.
- `apps/web/public/sw.js`: service worker (cache, push e clique em notificação).
- `apps/web/src/demo`: mock da API usado apenas no build de demonstração (`VITE_DEMO=true`).
- `scripts`: smoke tests de integração.
- `docs`: documentação de produção e status.

## Comandos obrigatórios

Execute na raiz. Antes de finalizar qualquer tarefa:

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

Outros comandos úteis:

```sh
npm run dev:api
npm run dev:web
npm run lint:fix
```

Não troque npm por pnpm/yarn. Não crie scripts paralelos sem necessidade.

## Modo demonstração (vitrine)

O build de vitrine (Vercel, GitHub Pages) roda sem API real: com `VITE_DEMO=true` o frontend usa um mock local em `apps/web/src/demo/`, onde `api.ts` responde `/api/*` e `data.ts` guarda os dados fictícios. Em qualquer outro build o import `@/demo/api` é trocado por `src/demo/disabled.ts` (alias em `vite.config.ts`) e o mock fica fora do bundle.

**Sempre que a estrutura do frontend ou da API mudar, corrija o mock no mesmo trabalho.** Atualize `apps/web/src/demo/api.ts` e `data.ts` quando houver:

- rota nova, ou campo novo/renomeado consumido pelo painel (`useAppController.ts`, `HomePage.vue` e componentes);
- mudança em conversas, mensagens, estado do atendimento (IA/aguardando/humano), sessão do WhatsApp ou indicadores da tela Início;
- mudança em configurações, base de conhecimento, categorias, notificações ou simulação;
- mudança no formato de erro, status HTTP ou paginação por `cursor`.

Regras do mock:

- Responder no mesmo formato da API Fastify, incluindo `{ error }` com o status correto e listas com `nextCursor`.
- O modo demo não tem WebSocket: `connectWs` é ignorado. Se um fluxo passar a depender de evento em tempo real, ajuste a tela para funcionar com recarregamentos REST.
- Nunca copie nomes, telefones, conversas, e-mails ou chaves reais para as fixtures; os textos seguem português do Brasil.
- Valide os dois builds antes de finalizar: `VITE_DEMO=true npm run build -w @atendia/web` (vitrine com mock) e `npm run build -w @atendia/web` (produção, sem dados de demonstração).
- O deploy de vitrine usa o `vercel.json` da raiz, que já roda o build com `VITE_DEMO=true` e publica `apps/web/dist`. Se o caminho ou o comando do build mudar, atualize o `vercel.json` e o `README.md`.

## Regras de interface

- Todo texto visível ao usuário deve estar em português do Brasil.
- **Botões de ação devem ficar alinhados à direita** (formulários, modais, cards e barras de ação).
- **Botões devem ter ícones informativos** de `lucide-vue-next` sempre que representarem uma ação (salvar, excluir, assumir, encerrar, notificar, cancelar, testar etc.).
- Ações destrutivas usam `btn-danger` ou `danger-link`, nunca o estilo primário.
- Toda ação assíncrona precisa de feedback de carregamento: spinner no botão, texto de progresso (ex.: “Salvando…”), `:disabled` e, quando útil, `:aria-busy`.
- Toda ação deve terminar com feedback: toast de sucesso/erro (`showToast`) ou mensagem clara na tela. Não deixe cliques silenciosos.
- Nunca mostre mensagens técnicas cruas ao usuário; traduza erros para português.
- Modais de confirmação devem deixar explícito o efeito da ação, especialmente quando enviam mensagem ao cliente.
- Siga os padrões existentes em `apps/web/src/pages`, `components`, `composables/useAppController.ts` e `style.css`.
- Mantenha responsividade: mobile usa header/toolbar própria; desktop usa `.desktop-toolbar`.
- Não adicione textos de funcionalidade futura (“em breve”, “chegará aqui”, placeholders de roadmap) em cards, telas ou layouts. Só mostre o que já existe e funciona.
- Toasts ficam no topo no mobile e no canto superior direito no desktop.
- A central de notificações fica no drawer lateral direito; configurações de push pertencem a ela, não à página de Configurações.
- Preserve acessibilidade: `aria-label`, `aria-busy`, `role="alert"`/`status`, foco visível e navegação por teclado.

## Regras de API

- Valide entradas com `zod`; nunca confie em `req.body`, `params` ou `query`.
- Rotas autenticadas usam o `userId` injetado pelo hook de sessão; não aceite `userId` do cliente.
- Erros de negócio devem ser mensagens curtas em português.
- Nunca registre segredos, cookies, tokens, chaves ou conteúdo sensível em logs.
- Comparações de segredos usam `safeEqual`. Não use `===` para tokens.
- Respeite rate limits existentes; ações caras de IA já têm limites próprios.
- Novos endpoints devem reaproveitar `schema(...)` para documentação OpenAPI.
- Use ESM com extensão `.js` nos imports do `apps/api` (NodeNext).
- Modelos Mongoose devem usar `timestamps: true` quando fizer sentido e nomes de coleção explícitos em modelos novos.
- Alterações de ambiente devem ser refletidas em `.env.example`/`.env.prod.example` e no `README.md`.

## Regras de WhatsApp/WAHA

- Normalize identificadores de chat com `canonicalChatId`; o WAHA pode enviar `@lid`, `@s.whatsapp.net` e `@c.us`.
- Só trate chats privados via `privateChat`.
- Nunca descarte eventos por falta de `payload.chatId`; derive o chat pelos campos do WAHA.
- Presença “digitando” deve iniciar ao enfileirar/processar e parar ao responder, cancelar ou encaminhar.
- Handoffs devem gerar notificação persistida e push para os dispositivos inscritos.
- Não envie mensagens reais ao cliente em testes automatizados.

## Notificações push

- VAPID público pode ir ao cliente; `VAPID_PRIVATE_KEY` é segredo do servidor.
- Alterar o par VAPID invalida inscrições existentes; documente que é preciso reativar.
- Inscrições inválidas (`401`, `403`, `404`, `410`) devem ser removidas.
- O clique na notificação deve abrir a central/conversa via deep link `?chat=<chatId>`.
- Testes de push também devem aparecer na central de notificações.

## Segurança

- Nunca commite `.env`, `.env.prod`, chaves, sessões do WhatsApp ou dados de clientes.
- Nunca exponha `VAPID_PRIVATE_KEY`, `WAHA_API_KEY`, `COOKIE_SECRET` ou chaves OpenRouter no frontend.
- Não adicione dependências sem necessidade; prefira o que já existe no projeto.
- Não altere `docker-compose.prod.yml` para publicar MongoDB/WAHA publicamente.

## Testes e qualidade

- Lógica de API deve ter testes em `apps/api/test` quando houver regra relevante.
- Testes devem ser determinísticos; evite depender de rede/WAHA real.
- Não reduza cobertura de testes existentes sem justificativa.
- Corrija lint/typecheck/test/build antes de considerar a tarefa concluída.

## Git

- Não faça commit, push, amend ou PR sem solicitação explícita.
- Preserve mudanças existentes de terceiros; não reformate arquivos inteiros só por estilo.
- Mantenha mensagens de commit curtas e no padrão do repositório quando solicitado.
