# AtendIA

Central de atendimento via WhatsApp para pequenos negócios: conversas, automação com IA, pedidos, entregas e indicadores em um painel único, responsivo e instalável como PWA.

> **Estado do projeto:** MVP em desenvolvimento. O ambiente roda localmente com Node.js, MongoDB e WAHA via Docker; a homologação completa com um número real de WhatsApp ainda está pendente. Detalhes no [status da implementação](docs/STATUS-IMPLEMENTACAO.md).

## Telas

| Login | Início |
| --- | --- |
| ![Tela de login](images/01-login.jpg) | ![Painel inicial com as pendências do dia](images/02-inicio.jpg) |

| Resultados | Conversas |
| --- | --- |
| ![Indicadores com o período de 7 dias selecionado](images/03-resultados.jpg) | ![Conversas e atendimento](images/04-conversas.jpg) |

| Pedidos | Entregas |
| --- | --- |
| ![Fila de pedidos com cards de revisão](images/05-pedidos.jpg) | ![Entregas de pedidos e avulsas](images/06-entregas.jpg) |

| Conhecimento | Configurações |
| --- | --- |
| ![Base de conhecimento usada pela IA](images/07-conhecimento.jpg) | ![Configurações de pedidos](images/08-configuracoes.jpg) |

| Central de notificações | Tema escuro |
| --- | --- |
| ![Central de notificações](images/09-notificacoes.jpg) | ![Resultados no tema escuro](images/10-tema-escuro.jpg) |

| No celular (PWA) | |
| --- | --- |
| ![Início no celular](images/11-mobile.jpg) | |

## O que o painel faz

- **Conversas:** recebe o WhatsApp por conta, responde automaticamente com base no conhecimento cadastrado e passa para uma pessoa quando necessário.
- **IA:** tópicos verificados, sugestões de resposta, rascunhos de tópicos e análise de conversas em segundo plano.
- **Pedidos:** a IA coleta o pedido, o cliente confirma o resumo e a equipe revisa, edita, confirma, cancela ou finaliza.
- **Entregas:** cotação e acompanhamento pela Uber Direct, com entregas avulsas e avisos automáticos ao cliente.
- **Início e Resultados:** pendências operacionais em um painel de ação e indicadores de atendimento, pedidos, entregas e conhecimento.
- **Configurações:** conexão do WhatsApp, automação, pedidos, entrega, IA, atendimento humano e aparência.

A descrição completa de cada tela e fluxo está em [Funcionalidades](docs/FUNCIONALIDADES.md).

## Começar localmente

Requisitos: Node.js 24+, npm 11+ e Docker Desktop (somente para MongoDB e WAHA). Internet é necessária para WhatsApp e OpenRouter.

```sh
npm install
cp .env.example .env
```

Antes de subir os contêineres, ajuste o `.env`:

- `COOKIE_SECRET`, `WAHA_API_KEY` e `WAHA_WEBHOOK_SECRET`: três segredos aleatórios e diferentes (por exemplo, `openssl rand -hex 32`).
- `WEB_PORT`: porta do painel local (padrão `5173`). Ao trocar, ajuste também `WEB_ORIGIN` para a mesma origem, por exemplo `WEB_PORT=5180` e `WEB_ORIGIN=http://127.0.0.1:5180`, e reinicie a API e o front — a API lê o `.env` só ao iniciar, e a origem divergente retorna `Origem inválida` no login.
- `BUSINESS_TIME_ZONE`: fuso usado pela IA e pela agenda do atendente (padrão `America/Campo_Grande`).
- `OPENROUTER_API_KEY` e `OPENROUTER_TEXT_MODEL`: opcionais; habilitam IA, transcrição de áudio e leitura de imagens com `OPENROUTER_TRANSCRIPTION_MODEL` e `OPENROUTER_IMAGE_MODEL`.
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT`: opcionais; habilitam notificações push. Gere uma vez com `npx web-push generate-vapid-keys --json` e use sempre o mesmo par.

Depois:

```sh
docker compose up -d
npm run user:create
```

Em dois terminais:

```sh
npm run dev:api
```

```sh
npm run dev:web
```

Abra <http://127.0.0.1:5173> (ou a porta de `WEB_PORT`) e entre com a conta criada. A documentação OpenAPI fica em <http://127.0.0.1:8787/docs>.

A automação começa desligada em cada conta e pode ser ativada em **Configurações**. Os comandos `npm run user:list`, `user:delete`, `user:reset-password` e `user:disable` administram contas pelo terminal. **Nunca publique o `.env`** — ele já está no `.gitignore`.

## Vitrine sem servidor

O painel pode ser publicado como demonstração clicável, sem API, banco ou WhatsApp:

```sh
VITE_DEMO=true npm run build -w @atendia/web
```

O resultado fica em `apps/web/dist` e usa dados fictícios em memória; o login aceita qualquer usuário e senha. No Vercel, o [`vercel.json`](vercel.json) da raiz já configura esse build. Sem `VITE_DEMO`, o build normal aponta para a API real e não inclui o mock.

## Como funciona

```text
WhatsApp ↔ WAHA/GOWS ↔ API Fastify ↔ painel Vue
                         │
                         ├── MongoDB: contas, configurações, tópicos e estado
                         └── OpenRouter: respostas e transcrição, quando ativados
```

O MongoDB não guarda uma cópia integral das mensagens: o histórico é consultado no WAHA sob demanda. Toda chamada ao OpenRouter passa por [`apps/api/src/ai/client.ts`](apps/api/src/ai/client.ts), e os prompts ficam em [`apps/api/src/ai/prompts.ts`](apps/api/src/ai/prompts.ts) — as regras para alterar essa camada estão no [`AGENTS.md`](AGENTS.md).

## Documentação

| Documento | Conteúdo |
| --- | --- |
| [Funcionalidades](docs/FUNCIONALIDADES.md) | O que cada tela e fluxo faz, com limites e cuidados |
| [Produção](docs/PRODUCAO.md) | Deploy com Docker Compose e HTTPS |
| [Banco de dados](docs/BANCO-DE-DADOS.md) | Coleções, campos, índices e retenção |
| [Testes](docs/TESTES.md) | Camadas de teste e o que cada uma cobre |
| [Status](docs/STATUS-IMPLEMENTACAO.md) | O que está implementado e o que falta homologar |
| [Especificação do MVP](docs/ATENDIA_ESPECIFICACAO_MVP.md) | Escopo e decisões planejadas |
| [Frontend](apps/web/README.md) | Organização do código do painel |

## Verificações

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

`npm test` cobre as regras da API sem Mongo, rede ou WhatsApp. Para navegador, `npm run test:e2e` usa o modo demonstração e `npm run test:e2e:live` usa a simulação com API local e OpenRouter. Os cenários de IA real rodam com `npm run test:ai`. Veja [docs/TESTES.md](docs/TESTES.md).

## Produção

O deploy recomendado usa Docker Compose com a API servindo o painel, MongoDB e WAHA na mesma rede privada. O passo a passo, os segredos e a configuração de HTTPS estão em [docs/PRODUCAO.md](docs/PRODUCAO.md). Atualizações usam `./update.sh`; faça backup dos volumes `mongo_data` e `waha_data` e do `.env.prod`.

## Estrutura do projeto

- `apps/api`: API Fastify, regras de atendimento e integrações. A organização interna está em [`apps/api/README.md`](apps/api/README.md).
- `apps/api/src/http`: rotas, controllers, schemas, hooks e tratamento de erros.
- `apps/api/src/services`: regras de negócio (pedidos, conversas, conhecimento, notificações e engine).
- `apps/api/src/integrations`: adaptadores de WAHA e geocoding.
- `apps/api/src/delivery`: domínio de entrega (Uber Direct, avisos e notificações).
- `apps/api/src/db`: modelos Mongoose e sequências.
- `apps/api/src/utils`: datas, fuso, segurança e textos auxiliares.
- `apps/api/src/ai`: cliente único do OpenRouter, prompts, schemas e tarefas de IA.
- `apps/web`: painel Vue 3 + Vite e PWA.
- `scripts`: smoke tests de integração.
- `docs`: funcionalidades, banco, produção, testes e status.

## Licença

O código deste repositório está sob a [licença MIT](LICENSE.md). WAHA, MongoDB, OpenRouter e demais dependências possuem suas próprias licenças e termos de uso.
