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
- **Pagamentos:** Checkout Pro do Mercado Pago, link na mensagem de confirmação, acompanhamento das cobranças, baixa pelo webhook e mensagem de pagamento aprovado.
- **Início e Resultados:** pendências operacionais em um painel de ação e indicadores de atendimento, pedidos, entregas e conhecimento.
- **Configurações:** conexão do WhatsApp, automação, pedidos, entrega, pagamento, IA, atendimento humano e aparência.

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
- `PUBLIC_API_URL`: endereço HTTPS público da API. É obrigatório para gerar links e receber webhooks do Mercado Pago; no `.env.prod.example` use o domínio público da aplicação.

### Mercado Pago (opcional)

A integração usa o **Checkout Pro** por meio da API de Preferences. É preciso ter uma conta vendedora do Mercado Pago. Para receber pagamentos reais, ative as credenciais de produção da aplicação; para testes, use as credenciais de teste e contas de teste diferentes para comprador e vendedor.

#### 1. Criar a aplicação e obter o Access Token

1. Acesse o [painel de aplicações do Mercado Pago](https://www.mercadopago.com.br/developers/panel/app) com a conta vendedora.
2. Crie uma aplicação para **Pagamentos online** usando **Checkout Pro**.
3. Abra a aplicação e, em **Credenciais**, escolha o ambiente. Para dinheiro real, ative e use o ambiente **Produção**. Copie o **Access Token**.

As instruções oficiais também estão em [Criar aplicação](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/create-application) e [Subir em produção](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/go-to-production).

#### 2. Expor a API publicamente

O webhook precisa chegar à API por HTTPS. Configure `PUBLIC_API_URL` no `.env` da raiz com a URL pública, sem caminho adicional, e reinicie a API. Exemplo com ngrok:

```sh
ngrok http 8787
```

```dotenv
PUBLIC_API_URL=https://seu-endereco.ngrok-free.app
```

```sh
npm run dev:api
```

Se o endereço público mudar, atualize `PUBLIC_API_URL`, reinicie a API e troque a URL do webhook no Mercado Pago pela nova URL exibida no AtendIA.

#### 3. Salvar a credencial e gerar a URL do webhook

Em **Configurações → Pagamento**:

1. Cole o **Access Token** e salve. A aplicação valida a conta e passa a exibir a **URL do webhook**.
2. Copie essa URL.

O Access Token fica somente no servidor e nunca é exibido novamente.

#### 4. Configurar o webhook no Mercado Pago

1. Na aplicação do Mercado Pago, abra a área de **Webhooks** ou **Notificações**.
2. Cadastre a URL copiada.
3. Marque **somente o evento Pagamentos** (`payment`). Não é necessário marcar Ordens de pagamento, assinaturas ou eventos de outros produtos.
4. Salve e copie a **chave secreta** da assinatura exibida pelo Mercado Pago.

O evento Pagamentos avisa quando um pagamento é criado ou muda de situação. A aplicação não confia na situação enviada no corpo do aviso: ela consulta o pagamento diretamente no Mercado Pago antes de confirmar ou liberar o pedido. A documentação oficial é [Configurar notificações de pagamento](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/payment-notifications).

#### 5. Concluir e habilitar

1. De volta ao AtendIA, cole a **chave secreta do webhook** e salve.
2. Confira a conta e o ambiente reconhecidos e habilite **Pagamento via Mercado Pago**.
3. Confirme que a mensagem ao confirmar o pedido contém `{{link_pagamento}}`. Ela pode ser editada em **Configurações → Pedidos**, junto com as demais mensagens do pedido.
4. Faça um pedido de teste e confira a cobrança em **Pagamentos**.

#### Teste ou pagamento real?

No Checkout Pro, a conta vendedora de teste é criada automaticamente com a aplicação e usa um Access Token `APP_USR-`. Para concluir uma compra de teste, entre no checkout com uma **conta de comprador de teste**, diferente da conta vendedora, de preferência em uma janela anônima. O comprador não pode ser a sua conta real do Mercado Pago.

Se a tela do Mercado Pago informar que “uma das partes é de teste”, confira estes dois pontos:

- **Para testar:** crie e use uma conta de comprador de teste em **Suas integrações → sua aplicação → Contas de teste**. Saia da sua conta real e faça o pagamento com o comprador de teste; use os cartões de teste disponíveis na documentação.
- **Para receber dinheiro real:** ative as credenciais de produção da sua conta vendedora real, salve esse novo Access Token no AtendIA e pague com uma conta real.

As instruções oficiais estão em [Contas de teste](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/test-accounts) e [Realizar compras de teste](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/integration-test/test-purchases).

Na tela **Simular notificação**, teste o evento **Pagamentos** (`payment`; pode aparecer como “Pagamentos (legacy)”, pois o AtendIA usa a API de Preferences/Payments do Checkout Pro). Eventos de `order` pertencem a outra API e não confirmam essas cobranças; a aplicação responde `200` e ignora esses eventos quando a assinatura é válida. Se a simulação retornar `401`, copie novamente a chave secreta atual da mesma configuração de webhook em que a URL foi salva e salve no AtendIA.

A simulação só testa a entrega do aviso. Para alterar um pagamento, use o **ID numérico de um pagamento existente** no Mercado Pago, não o ID da preferência exibido no link. O AtendIA sempre consulta o pagamento no provedor; um aviso simulado com um ID que não existe é aceito e ignorado, sem marcar o pedido como pago.

O pagamento usa o total do pedido, incluindo a entrega quando não isenta. Pagamentos pendentes não liberam a retirada nem a entrega; a confirmação pode vir pelo webhook ou pela consulta periódica e manual. Pagamentos manuais, links expirados, geração de outro link e reenvios ficam na página **Pagamentos**. Trocar o Access Token cria outra conexão, preservando as cobranças já emitidas; atualizar a chave do webhook mantém a URL já cadastrada.

Cobranças ainda não pagas podem ser excluídas pelo menu de ações da página **Pagamentos**. Em ambiente de teste, pagamentos já aprovados também podem ser excluídos. A aplicação consulta o Mercado Pago e tenta encerrar o link aberto antes de removê-la. Cobranças em processamento, em revisão, estornadas ou contestadas permanecem no histórico, e pagamentos aprovados em produção não podem ser excluídos.

Pedidos de simulação também podem gerar um link real do Checkout Pro, por exemplo com credenciais de teste. Nesse modo, a confirmação com o link e o aviso de pagamento aprovado aparecem na conversa de simulação, sem enviar mensagens ao WhatsApp. Em **Configurações → Pedidos**, os avisos ao registrar, confirmar e cancelar pedidos e a confirmação de pagamento vêm habilitados por padrão e podem ser desligados separadamente.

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
npm run build:demo
```

O resultado fica em `apps/web/dist-demo` e usa dados fictícios em memória; o login aceita qualquer usuário e senha. No Vercel, o [`vercel.json`](vercel.json) da raiz já configura esse build. O build normal fica em `apps/web/dist`, aponta para a API real e não inclui o mock.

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
