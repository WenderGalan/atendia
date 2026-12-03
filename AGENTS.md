# AGENTS.md

Guia para agentes que trabalham neste repositório. Siga estas regras antes de alterar código.

## Visão geral

AtendIA é uma central de atendimento via WhatsApp. Monorepo com npm workspaces:

- `apps/api`: Fastify + TypeScript + Mongoose, integração com WAHA e OpenRouter.
- `apps/web`: Vue 3 + Vite + Tailwind, PWA instalável.
- `apps/web/public/sw.js`: service worker (cache, push e clique em notificação).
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
