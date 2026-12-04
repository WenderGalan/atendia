# API do AtendIA

API Fastify + TypeScript + Mongoose. Este documento explica a organização do código e onde cada tipo de alteração deve entrar.

## Direção das dependências

```text
http/routes  →  http/controllers  →  services / integrations / db / utils
```

- `routes` só registra método, path, OpenAPI e limites. Não contém regra de negócio.
- `controllers` validam a entrada, chamam services e montam a resposta HTTP.
- `services` concentram as regras de negócio e não conhecem rotas.
- `integrations` isolam sistemas externos (WAHA e geocoding).
- `db` é a única camada que declara modelos Mongoose.
- `utils` guarda funções puras e pequenas, sem depender de HTTP.

Exceções documentadas:

- `services/engine.ts` recebe o servidor Fastify em `setEmitter` para publicar eventos no WebSocket.
- `services/simulation.ts` é um módulo vertical de desenvolvimento e registra as próprias rotas; a chamada fica isolada em `http/routes/simulation.routes.ts`.
- `ai/` mantém a integração com OpenRouter e os prompts; a fachada pública continua em `src/ai.ts`.

## Estrutura

```text
src/
├── main.ts                 # bootstrap: conecta Mongo, roda migrations, inicia workers e escuta
├── app.ts                  # monta o Fastify, plugins, hooks, error handler e rotas
├── config.ts               # leitura e validação do ambiente
├── cli.ts                  # comandos administrativos de usuário
├── ai.ts                   # fachada pública da IA
├── ai/                     # cliente OpenRouter, prompts, schemas e tarefas de IA
├── db/
│   ├── models.ts           # modelos e índices Mongoose
│   └── sequences.ts        # contadores de pedido/entrega
├── delivery/               # domínio de entrega: Uber Direct, avisos e notificação
├── integrations/           # WAHA e geocoding
├── http/
│   ├── context.ts          # helpers de request (usuário autenticado e parâmetro :id)
│   ├── openapi.ts          # helper de documentação das rotas
│   ├── hooks/              # autenticação/origem por requisição
│   ├── errors/             # tratamento central de erros
│   ├── schemas/            # schemas zod compartilhados
│   ├── controllers/        # handlers HTTP por domínio
│   └── routes/             # registro dos endpoints por domínio
├── services/               # regras de negócio
└── utils/                  # datas, fuso, segurança e rodapé automático
```

## O que entra em cada pasta

| Pasta | Entra | Não entra |
|---|---|---|
| `http/routes` | `app.get/post/...`, `schema(...)`, `rateLimit`, `bodyLimit` | consulta ao Mongo, envio de WhatsApp, regra de pedido |
| `http/controllers` | parse com zod, `id(req)`, `reply.code`, chamada de service | query Mongoose complexa, prompt, chamada direta ao OpenRouter |
| `http/schemas` | schemas zod usados por mais de um controller ou grandes | regra de negócio |
| `http/hooks` | autenticação, origem, injeção de `userId` | regra de domínio |
| `http/errors` | tradução de erro para status/mensagem HTTP | decisão de negócio |
| `services` | regras de pedido, conversa, conhecimento, notificação, engine | `FastifyReply`, registro de rota |
| `integrations` | cliente WAHA, geocoding | regra de atendimento |
| `db` | schemas, modelos, índices e sequências | resposta HTTP |
| `utils` | funções puras e utilitários pequenos | acesso a banco ou rede |
| `ai` | prompts, schemas de resposta e chamadas OpenRouter | acesso a banco fora do padrão existente |

## Como adicionar um endpoint

1. Defina ou reutilize o schema zod em `http/schemas`.
2. Coloque a regra de negócio em `services` (ou `delivery`/`integrations` quando for o domínio certo).
3. Crie o handler em `http/controllers/<dominio>.controller.ts` usando `FastifyRequest`/`FastifyReply`.
4. Registre a rota em `http/routes/<dominio>.routes.ts` com `schema(...)` e os limites necessários.
5. Garanta que o módulo já é chamado em `http/routes/index.ts` (novos domínios precisam ser adicionados ali).
6. Crie o teste na pasta espelhada em `apps/api/test`.
7. Se a rota ou o payload mudar o contrato usado pelo painel, atualize `apps/web/src/demo/` no mesmo trabalho.

## Testes

Os testes seguem a mesma organização do source:

```text
test/
├── ai/            # ai/client, decision, prompts e fluxos de IA
├── db/            # modelos e documentação do banco
├── delivery/      # statusNotice e Uber Direct
├── integrations/  # WAHA e geocoding
├── services/      # regras de negócio
├── utils/         # datas, fuso, segurança e textos
└── http/          # reservado para testes de controllers/rotas
```

Regras:

- O nome da pasta do teste deve corresponder à pasta do módulo testado.
- O teste pode ter nome de cenário (`draftInput.test.ts`), mas precisa ficar na pasta do domínio correto.
- Mocks de módulo (`vi.mock`) usam caminho relativo ao arquivo de teste; ao mover um teste, ajuste o mock junto.
- Testes não dependem de Mongo, WAHA ou rede.

## Convenções

- ESM com extensão `.js` nos imports (NodeNext).
- Toda entrada de request é validada com `zod`; não confie em `req.body`, `params` ou `query`.
- O `userId` vem do hook de sessão; nunca aceite `userId` do cliente.
- Erros de negócio são mensagens curtas em português.
- Segredos, tokens, cookies e conteúdo de conversa não vão para log.
- Chamadas ao OpenRouter passam somente por `ai/client.ts`; prompts ficam em `ai/prompts.ts`.
- Não crie barrels novos: importe o módulo diretamente.
- `main.ts` e `dist/main.js` são o entrypoint de produção; não mova esse arquivo.

## Comandos

```sh
npm run dev:api
npm test
npm run lint
npm run typecheck
npm run build
```
