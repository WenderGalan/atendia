# Banco de dados

Este documento descreve cada coleção (tabela) do MongoDB usada pelo AtendIA: para que serve, quais dados guarda, quais índices a sustentam e como os registros são removidos. Ele deve ser atualizado sempre que uma coleção, campo, índice ou regra de retenção mudar.

## Visão geral

- O banco é o MongoDB, acessado pela API Fastify com Mongoose.
- Os schemas ficam em [apps/api/src/db/models.ts](../apps/api/src/db/models.ts) e são a fonte de verdade dos campos e índices.
- Toda coleção de domínio é escopada por `userId`. As consultas sempre incluem esse filtro, e os índices de consulta por conta começam por `userId`.
- O MongoDB **não guarda o histórico completo das mensagens**: o conteúdo das conversas é consultado no WAHA sob demanda. Ficam no banco apenas dados operacionais, IDs de referência, rascunhos, pedidos, métricas e configurações.
- Modelos com `timestamps: true` mantêm `createdAt` e `updatedAt` automaticamente.
- Nomes de coleção são explícitos nos modelos que não usam o nome padrão do Mongoose.

## Relações principais

- `users` tem 1:1 com `settings`, `whatsapp_sessions` e `simulations`.
- `users` tem 1:N com `conversations`, `orders`, `deliveries`, `customer_addresses`, `automation_jobs`, `notifications`, `push_subscriptions`, `analytics_events`, `knowledge_topics`, `knowledge_categories` e `knowledge_suggestion_runs`.
- `conversations` tem 1:N com `automation_jobs`. Um pedido pode apontar para uma conversa (`orders.conversationId`), mas pedidos de simulação não têm conversa real.
- `knowledge_topics.categories` guarda os **nomes** das categorias, não referências por `_id`. Ao renomear uma categoria, os tópicos da conta são atualizados.
- Itens, endereço, cotação e dados da entrega são subdocumentos embutidos em `orders`; não existem coleções separadas para eles.

## Resumo das coleções

| Coleção | Finalidade | Vínculo principal | Retenção/limpeza |
|---|---|---|---|
| `users` | Conta e acesso ao painel | Raiz do isolamento por conta | Removida pelo `user:delete`; pode ser desativada com `enabled: false` |
| `settings` | Configurações operacionais da conta | `userId` único por conta | Removida com a conta |
| `whatsapp_sessions` | Sessão WAHA vinculada à conta | `userId` único | Removida com a conta, após remover a sessão no WAHA |
| `conversations` | Estado operacional de cada chat | `userId` + `chatId` único | Sem TTL; removida com a conta |
| `analytics_events` | Eventos para os indicadores de Resultados | `userId` + `conversationId` opcional | Sem TTL; removida com a conta |
| `simulations` | Conversa de teste da própria conta | `userId` único | Limpa pelo endpoint de simulação; removida com a conta |
| `knowledge_topics` | Base de conhecimento (perguntas e respostas) | `userId` | Removida com a conta |
| `knowledge_categories` | Categorias normalizadas do conhecimento | `userId` + `normalizedName` único | Removida com a conta |
| `orders` | Pedidos estruturados e seu ciclo de vida | `userId` + `draftId` único | Sem TTL; removida com a conta |
| `mercado_pago_connections` | Credenciais validadas das contas do Mercado Pago | `userId` | Sem TTL; necessária para cobranças históricas |
| `payments` | Cobrança de cada pedido e histórico de links e tentativas | `userId` + `orderId` único | Sem TTL; removida com a conta |
| `payment_events` | Fila persistente de notificações do Mercado Pago | `connectionId` + pagamento do provedor | Mantém o último estado por recurso; remoção com a conta |
| `customer_addresses` | Último endereço de entrega por conversa | `userId` + `chatId` único | Removida com a conta e ao limpar a simulação |
| `deliveries` | Entregas avulsas solicitadas à Uber | `userId` | Sem TTL; removida com a conta |
| `automation_jobs` | Fila de trabalhos atrasados (respostas e inatividade) | `conversationId` | Sem TTL; removida com a conta |
| `push_subscriptions` | Dispositivos inscritos em notificações push | `userId` + `endpoint` único | Removida ao desinscrever, quando o provedor indica inscrição inválida e com a conta |
| `notifications` | Central de notificações persistida | `userId` | Limpa pelo endpoint da central; removida com a conta |
| `knowledge_suggestion_runs` | Execuções de “Sugerir pelas conversas” | `userId` + `activeKey` | Mantém as 10 últimas por conta e expira em 30 dias após concluir |

## Coleções

### `users`

**Para que serve:** representa uma conta de acesso ao painel. É a raiz do isolamento de dados: todas as demais coleções de domínio apontam para o `_id` de um usuário.

**Campos principais:**

- `name`: nome exibido no painel.
- `login`: identificador de entrada, em minúsculas, único.
- `passwordHash`: hash Argon2id; a senha nunca é armazenada em texto puro.
- `avatar`: foto de perfil como data URL, limitada pelo painel e pela API.
- `enabled`: permite desativar o acesso sem excluir a conta.
- `sessionHashes`: hashes dos tokens de sessão ativos; o token original fica apenas no cookie.
- `categoriesInitializedAt`: marca quando as categorias iniciais foram criadas.

**Índices:**

- `{ login: 1 }`, único: login e listagem da CLI.
- `_id`: índice padrão do MongoDB, usado nas consultas por conta.

**Quem usa:** login, perfil, troca de senha, CLI de usuários e todos os hooks de sessão que injetam `userId` nas rotas.

**Retenção:** a CLI `user:delete` remove o usuário e os dados das coleções por `userId`. Contas podem ser desativadas sem exclusão.

### `settings`

**Para que serve:** guarda a configuração operacional de cada conta, em um documento único por usuário.

**Campos principais:**

- Automação e atendimento: `simulationEnabled`, `automationEnabled`, `attendantAvailable`, `attendantScheduleEnabled`, `attendantSchedule` e `unavailableMessage`.
- IA: `historyLimit`, `responseDelaySeconds`, `temperature`, `reasoningEffort`, `additionalInstructions` e `automaticReplyFooter`.
- Mensagens e comandos: mensagens de handoff, assunção, encerramento, inatividade, pedido e entrega; `commandAssume` e `commandClose`.
- Inatividade: `inactivityHours`, avisos e mensagem de encerramento.
- Notificações da equipe: `handoffNotifyEnabled` (encaminhamento para atendente), `orderNotifyEnabled` (pedido aguardando confirmação), `orderScheduledNotifyEnabled`/`orderScheduledNotifyMinutes` (pedido programado avisado minutos antes do horário), `knowledgeCompletedNotifyEnabled` (análise de conversas concluída), `knowledgeFailedNotifyEnabled` (falha na análise), `paymentNotifyEnabled` (pagamentos) e `waitingAlertEnabled`/`waitingAlertMinutes` (aviso de espera longa uma vez por espera). Todos os interruptores ficam ligados por padrão quando o campo não existe; o aviso de pedido programado usa 60 minutos quando o campo de minutos não existe.
- Pedidos: `ordersEnabled`, modalidades de entrega/retirada, `orderSequence`, `deliverySequence`, mensagens do ciclo do pedido e os padrões automáticos `orderReceivedNotifyEnabled`, `orderConfirmedNotifyEnabled` e `orderCanceledNotifyEnabled`, todos ligados quando ausentes. A mensagem ao registrar só é enviada se o padrão estiver ligado; os avisos ao confirmar e ao cancelar usam o padrão para marcar o aviso de cada atendimento, que ainda pode ser alterado pela equipe.
- Entregas: `deliveryQuoteEnabled`, notificações para a equipe e para o cliente, textos por status e credenciais da Uber.
- Pagamento: `mercadoPagoEnabled`, `mercadoPagoConnectionId`, `mercadoPagoLinkExpiryMinutes`, `paymentNotifyEnabled`, `paymentCustomerNotifyEnabled` e `paymentApprovedMessage`. O padrão é desabilitado, validade de 24 horas e avisos de pagamento e confirmação ao cliente habilitados quando ausentes.
- Loja: `storeAddress`, usado como endereço de retirada nas cotações e entregas.

**Índices:**

- `{ userId: 1 }`, único: leitura e atualização da configuração da conta; também serve ao upsert de `userSettings`.

**Dados sensíveis:** `uberClientSecret` e `uberWebhookSecret` são segredos do servidor, ficam no documento e são mascarados nas respostas da API. Nunca devem aparecer em logs, notificações ou no frontend. As credenciais do Mercado Pago ficam em `mercado_pago_connections`, referenciadas apenas pelo identificador.

**Quem usa:** praticamente todas as rotas autenticadas, o motor de atendimento, a simulação, a cotação/entrega e o webhook da Uber.

**Retenção:** removida junto com a conta.

### `whatsapp_sessions`

**Para que serve:** vincula a conta à sessão do WAHA que conecta o número de WhatsApp.

**Campos principais:**

- `userId`: dono da sessão, único.
- `wahaSessionName`: nome da sessão no WAHA, único e gerado como `user_<userId>`.
- `status`: estado reportado pelo WAHA (por exemplo, `WORKING` ou `STOPPED`).
- `connectedNumber`: número conectado, quando disponível.
- `lastConnectedAt`: último momento em que a sessão esteve funcionando.

**Índices:**

- `{ userId: 1 }`, único: busca da sessão da conta.
- `{ wahaSessionName: 1 }`, único: identificação da conta a partir de eventos e webhooks do WAHA.

**Quem usa:** conexão/QR, status da sessão, eventos do WAHA, envio de mensagens e CLI.

**Retenção:** removida com a conta; a CLI remove primeiro a sessão no WAHA e depois o registro local.

### `conversations`

**Para que serve:** mantém o estado operacional de cada conversa privada, sem armazenar o histórico completo de mensagens.

**Campos principais:**

- Identificação: `userId`, `chatId`, `contactId` e `contactName`.
- Estado do atendimento: `state` (`AI`, `WAITING_HUMAN`, `HUMAN`), `assignedTo` e `handoffReason`.
- Controle de mensagens: `lastIncomingMessageId`, `lastHandledMessageId`, `pendingMessageIds`, `recentEventIds`, `recentOutboundIds`, `imageDescriptions` (até 10 descrições) e `audioTranscriptions` (até 10 transcrições).
- Inatividade e pausa: `lastAgentMessageAt`, `warningDueAt`, `closeDueAt`, `inactivityStage`, `temporaryPauseUntil`, `closedAt` e `closedReason`.
- Espera por atendimento humano: `attendantWaitingSince`, início da espera atual, e `attendantAlertedAt`, quando o aviso de espera longa foi emitido para esse episódio.
- Concorrência: `conversationVersion`, `sendLeaseUntil` e `outboundPendingUntil`.
- Métricas: `metricsCycleId`, que separa os ciclos usados pelos indicadores.
- Rascunho: `orderDraft`, com os dados parciais do pedido em andamento.

**Índices:**

- `{ userId: 1, chatId: 1 }`, único: identifica a conversa e impede duplicidade por conta/chat.
- `{ userId: 1, state: 1, updatedAt: -1 }`: inbox, contagem de conversas aguardando atendente e listagem por estado.
- `{ userId: 1, state: 1, attendantWaitingSince: 1 }`: varredura periódica de conversas em atendimento humano com espera vencida.

**Quem usa:** inbox, ações de assumir/encerrar, motor de atendimento, simulação, pedidos e cálculo de indicadores.

**Retenção:** não há TTL. A conversa é removida com a conta.

### `analytics_events`

**Para que serve:** registra os eventos que alimentam os gráficos e totais de atendimento da tela Resultados, sem duplicar contagens.

**Campos principais:**

- `userId`: dono do evento.
- `conversationId`: conversa relacionada, quando existente.
- `cycleId`: ciclo de atendimento usado para contar cada conversa uma única vez.
- `eventKey`: chave idempotente no formato `conversationId:evento`.
- `kind`: `activity`, `ai_reply`, `handoff` ou `human_takeover`.
- `occurredAt`: momento do evento.

**Índices:**

- `{ userId: 1, eventKey: 1 }`, único: garante idempotência ao registrar o mesmo evento.
- `{ userId: 1, occurredAt: 1 }`: consulta por período no dashboard.

**Quem usa:** `recordAnalyticsEvent` e a agregação do `/api/dashboard`.

**Retenção:** não há TTL; removida com a conta.

### `simulations`

**Para que serve:** mantém a conversa de teste local de uma conta, permitindo exercitar o atendimento sem enviar mensagens reais ao WhatsApp.

**Campos principais:**

- `userId`: dono da simulação, único.
- `messages`: mensagens fictícias com `id`, `body`, `fromMe`, `timestamp`, `action`, `reason` e `imageDescription`; inclui os avisos de confirmação e cancelamento dos pedidos de teste, que não são enviados ao WhatsApp.
- `clarificationCount`: contador de esclarecimentos do ciclo simulado.
- `state`: estado do atendimento simulado.
- `orderDraft`: rascunho de pedido criado durante a simulação.

**Índices:**

- `{ userId: 1 }`, único: uma simulação por conta.

**Quem usa:** rotas `/api/simulation` e o painel de simulação.

**Retenção:** `DELETE /api/simulation` limpa as mensagens, o rascunho, pedidos de simulação e o endereço de teste. Removida com a conta.

### `knowledge_topics`

**Para que serve:** é a base de conhecimento usada pela IA e pelo painel: pergunta/título, respostas alternativas, palavras-chave, categorias e resposta.

**Campos principais:**

- `userId`: dono do tópico.
- `source`: `manual` ou `additional_instructions`; o segundo é um tópico especial gerado a partir das instruções adicionais.
- `title`, `answer`, `alternativeQuestions` e `keywords`: conteúdo usado na busca e no contexto da IA.
- `categories`: nomes das categorias do tópico.
- `enabled`: permite desativar o tópico sem excluí-lo.

**Índices:**

- `{ userId: 1, enabled: 1, categories: 1 }`: contexto da IA e filtros por categoria.
- `{ userId: 1, source: 1 }`, único e parcial para `source: 'additional_instructions'`: garante um único tópico de instruções adicionais por conta.
- `{ userId: 1, updatedAt: -1 }`: listagem do Conhecimento ordenada pelos tópicos atualizados recentemente.

**Quem usa:** CRUD de Conhecimento, contexto da IA, importação de instruções adicionais e análise de sugestões.

**Retenção:** removida com a conta. O tópico de instruções adicionais é recriado a partir das configurações.

### `knowledge_categories`

**Para que serve:** mantém as categorias normalizadas disponíveis para classificar tópicos do conhecimento.

**Campos principais:**

- `userId`: dono da categoria.
- `name`: nome exibido.
- `normalizedName`: nome normalizado usado para impedir duplicidade e comparar categorias.
- `enabled`: permite ocultar uma categoria sem excluí-la.

**Índices:**

- `{ userId: 1, normalizedName: 1 }`, único: impede categorias duplicadas por conta.

**Quem usa:** CRUD de categorias, formulário de tópicos, filtros do Conhecimento e migração de categorias legadas.

**Retenção:** removida com a conta. A exclusão exige que a categoria não esteja em uso.

### `orders`

**Para que serve:** registra o pedido estruturado do cliente, incluindo itens, endereço, agendamento, cotação e entrega, além do ciclo de revisão e conclusão.

**Campos principais:**

- Identificação: `userId`, `conversationId` (opcional em simulação), `chatId`, `contactName`, `draftId`, `origin` e `number`.
- Conteúdo: `items`, `fulfillment` (`DELIVERY`/`PICKUP`), `address`, `scheduleText`, `scheduledFor`, `scheduledAlertedFor`, `notes` e `summary`. `scheduledAlertedFor` guarda o horário programado para o qual o aviso de pedido programado já foi emitido.
- Entrega: `quote` (cotação) e `delivery` (status, entregador, URL de rastreio e datas).
- Valores: `orderValueCents`, `deliveryFeeCents`, `deliveryFeeWaived`, `totalCents`, `paymentConfirmedAt` e `packageWeightKg`. `deliveryFeeWaived` indica que o atendente isentou a entrega na confirmação; nesse caso `deliveryFeeCents` fica zerado e `totalCents` soma apenas o pedido.
- Ciclo: `status` (`AWAITING_REVIEW`, `CONFIRMED`, `COMPLETED`, `CANCELED`), `confirmedAt`, `completedAt`, `canceledAt` e `cancelReason`.
- Controle: `confirmationLockToken` e `confirmationLockedUntil` impedem confirmações simultâneas e expiram sem intervenção manual.

**Índices:**

- `{ userId: 1, status: 1, createdAt: -1 }`: fila de pedidos por status.
- `{ userId: 1, status: 1, scheduledFor: 1 }`: varredura de pedidos programados que estão perto do horário.
- `{ userId: 1, chatId: 1, createdAt: -1 }`: pedidos da conversa e último pedido do chat.
- `{ userId: 1, completedAt: -1 }`: indicadores de pedidos concluídos.
- `{ userId: 1, canceledAt: -1 }`: indicadores de pedidos cancelados.
- `{ userId: 1, delivery.status: 1, completedAt: -1 }`: indicadores e acompanhamento de entregas.
- `{ userId: 1, draftId: 1 }`, único: idempotência na criação do pedido a partir do rascunho.
- `{ userId: 1, createdAt: -1 }`: listagem geral de pedidos e consultas “mais recentes”.
- `{ 'delivery.externalId': 1 }`, esparso: webhook da Uber e buscas por identificador externo da entrega.

**Quem usa:** rotas de pedidos, tela Início, Resultados, motor de atendimento, simulação e webhook da Uber.

**Retenção:** não há TTL. Pedidos de simulação são apagados ao limpar a simulação; os demais são removidos com a conta.

### `customer_addresses`

**Para que serve:** guarda o último endereço de entrega informado em cada conversa, para reaproveitar no próximo pedido sem perguntar tudo novamente.

**Campos principais:**

- `userId`: dono do endereço.
- `chatId`: conversa de origem.
- `address`: rua, número, complemento, bairro, cidade, UF, CEP e referência.

**Índices:**

- `{ userId: 1, chatId: 1 }`, único: um endereço por conta/conversa.

**Dados sensíveis:** endereço é dado pessoal; não deve ser exposto em logs ou notificações.

**Quem usa:** motor de atendimento ao montar o contexto do pedido e ao registrar um novo pedido de entrega.

**Retenção:** removida com a conta e ao limpar a simulação (`__simulation__`).

### `deliveries`

**Para que serve:** registra entregas avulsas solicitadas à Uber, independentes de um pedido do catálogo.

**Campos principais:**

- Identificação: `userId`, `provider`, `externalId`, `status` e `number`.
- Acompanhamento: `trackingUrl`, dados do entregador e datas de solicitação/atualização/entrega.
- Endereços: `pickupAddress` e `dropoffAddress`.
- Destinatário e pacote: `recipientName`, `recipientPhone`, `packageDescription`, `packageQuantity`, `weightKg` e `dimensions`.
- Valores: `quote`, `paymentConfirmedAt`.

**Índices:**

- `{ userId: 1, createdAt: -1 }`: listagem de entregas da conta.
- `{ status: 1, updatedAt: -1 }`: polling das entregas ativas.
- `{ userId: 1, status: 1, deliveredAt: -1 }`: histórico de entregas concluídas.
- `{ userId: 1, status: 1, updatedAt: -1 }`: acompanhamento e contagens de entregas ativas/canceladas.
- `{ externalId: 1 }`: webhook da Uber e busca pelo identificador externo.

**Quem usa:** página de Entregas, tela Início, polling de status, webhook da Uber e indicadores de Resultados.

**Retenção:** não há TTL; removida com a conta.

### `automation_jobs`

**Para que serve:** é a fila de trabalhos atrasados do atendimento, como resposta com debounce, aviso de inatividade e encerramento por inatividade.

**Campos principais:**

- `userId` e `conversationId`: conta e conversa relacionadas.
- `kind`: `debounce_reply`, `inactivity_warning` ou `inactivity_close`.
- `dueAt`: quando o job deve ser executado.
- `status`: `pending`, `processing`, `done`, `failed` ou `cancelled`.
- `attempts`, `lockedAt` e `payload`: controle de execução e dados mínimos do job.
- `dedupeKey`: chave idempotente no formato `conversationId:kind:version`.

**Índices:**

- `{ dedupeKey: 1 }`, único: evita enfileirar o mesmo trabalho duas vezes.
- `{ status: 1, dueAt: 1 }`: busca do próximo job pendente e recuperação de jobs travados.
- `{ userId: 1, conversationId: 1, status: 1 }`: cancelamento dos jobs pendentes ao assumir ou encerrar a conversa.

**Quem usa:** motor de atendimento, rotina de polling e encerramento por inatividade.

**Retenção:** não há TTL. Jobs concluídos/falhos permanecem até a conta ser removida; o volume deve ser acompanhado em produção.

### `push_subscriptions`

**Para que serve:** guarda os dispositivos/navegadores que aceitaram receber notificações Web Push da conta.

**Campos principais:**

- `userId`: dono da inscrição.
- `endpoint`: endpoint push do dispositivo.
- `expirationTime`: expiração informada pelo navegador.
- `keys.p256dh` e `keys.auth`: chaves públicas/autenticação fornecidas pelo navegador.

**Índices:**

- `{ userId: 1, endpoint: 1 }`, único: uma inscrição por dispositivo/conta.

**Quem usa:** central de notificações, envio de push de handoff, pedido, entrega, conhecimento e teste.

**Retenção:** a inscrição é removida ao desinscrever, quando o provedor retorna `401`, `403`, `404` ou `410`, e com a conta.

### `notifications`

**Para que serve:** persiste as notificações exibidas na central do painel, mesmo quando o push não é entregue.

**Campos principais:**

- `userId`: dono da notificação.
- `kind`: `handoff`, `order`, `delivery`, `knowledge` ou `test`.
- `title` e `body`: conteúdo exibido.
- `chatId`: conversa relacionada, quando houver.
- `link`: deep link para abrir a central ou a análise.
- `readAt`: momento da leitura; `null` enquanto não lida.

**Índices:**

- `{ userId: 1, createdAt: -1 }`: listagem das notificações mais recentes.
- `{ userId: 1, readAt: 1 }`: contagem de notificações não lidas.

**Quem usa:** rotas `/api/notifications`, motor de atendimento, entrega, conhecimento e simulação.

**Retenção:** a central pode ser limpa pela API. As notificações são removidas com a conta.

### `knowledge_suggestion_runs`

**Para que serve:** acompanha as execuções em segundo plano de “Sugerir pelas conversas”, incluindo progresso, estatísticas, sugestões geradas e período analisado.

**Campos principais:**

- `userId` e `status`: dono e estado (`queued`, `running`, `completed`, `failed`).
- `from` e `to`: período analisado.
- `stats` e `progress`: números da análise e progresso exibido no painel.
- `suggestions`: tópicos sugeridos para revisão.
- `dismissedTitles`: sugestões descartadas pela pessoa.
- `error`: mensagem amigável em caso de falha.
- `startedAt`, `finishedAt` e `heartbeatAt`: controle de execução e recuperação de execuções travadas.
- `expiresAt`: data de expiração usada pelo TTL.
- `activeKey`: chave única da execução ativa da conta.

**Índices:**

- `{ status: 1, createdAt: 1 }`: recuperação de execuções antigas.
- `{ userId: 1, createdAt: -1 }`: última execução e histórico da conta.
- `{ activeKey: 1 }`, único e esparso: impede duas execuções ativas para a mesma conta.
- `{ expiresAt: 1 }`, TTL com `expireAfterSeconds: 0`: remove execuções concluídas após 30 dias.

**Quem usa:** rotas de sugestões, worker em segundo plano e central de notificações.

**Retenção:** mantém no máximo as 10 últimas execuções por conta e expira as concluídas após 30 dias. Também é removida com a conta.

### `mercado_pago_connections`

**Para que serve:** guarda uma credencial validada do Mercado Pago, separada por conta. Uma troca de token cria outra conexão, preservando a anterior para as cobranças e links já emitidos. O segredo do webhook pode ser cadastrado ou atualizado na mesma conexão para manter a URL já configurada no Mercado Pago.

**Campos principais:** `userId`, `accountId`, `accountLabel`, `environment`, `accessToken`, `webhookSecret`, `validatedAt` e `webhookVerifiedAt`. Os segredos nunca são devolvidos pela API nem registrados em logs.

**Índices:** `{ userId: 1, createdAt: -1 }` para localizar as conexões da conta.

**Retenção:** não há TTL. A conexão antiga não deve ser removida enquanto existir cobrança que dependa dela. É removida com a conta.

### `payments`

**Para que serve:** registra a cobrança de um pedido pelo Checkout Pro, o valor congelado, os links emitidos e as tentativas informadas pelo provedor. Um pagamento manual é uma resolução separada e auditável, não uma tentativa falsa do provedor.

**Campos principais:**

- Identificação e valor: `userId`, `orderId`, `orderNumber`, `chatId`, `contactName`, `connectionId`, `currency`, `orderValueCents`, `deliveryFeeCents`, `deliveryFeeWaived` e `amountCents`.
- Situação: `state` é a situação efetiva exibida; `providerState` é a derivada das tentativas do provedor. `paidAmountCents`, `paidAt` e `stateUpdatedAt` guardam o resultado financeiro.
- Links: `links[]` com `preferenceId`, `checkoutUrl`, `expiresAt`, `createdAt`, `closedAt` e `closeReason`. `linkDeliveryStatus` acompanha a mensagem inicial.
- Provedor: `attempts[]` normaliza pagamento, status, valores, moeda, método e datas. `lastSyncedAt` e `syncLockedUntil` controlam a sincronização.
- Mensagem: `customerConfirmationStatus`, data e erro do envio da confirmação ao cliente.
- Manual: `manualResolution` mantém a decisão ativa, motivo, autor, data e verificação do provedor; `manualAudit[]` preserva confirmações e desfazimentos, mesmo depois de inativos.

**Índices:**

- `{ userId: 1, orderId: 1 }`, único: uma cobrança por pedido e busca durante a confirmação e o webhook.
- `{ userId: 1, createdAt: -1 }`: listagem das mais recentes.
- `{ userId: 1, state: 1, createdAt: -1 }`: filtro por situação.

**Retenção:** sem TTL; necessário para acompanhar estornos e contestações. Removida com a conta.

### `payment_events`

**Para que serve:** caixa de entrada persistente para sincronizações acionadas pelo webhook, com nova tentativa e bloqueio contra processamento simultâneo. O status recebido no aviso não é usado para liberar o pedido.

**Campos principais:** `userId`, `connectionId`, `providerPaymentId`, `status` (`pending`, `processing`, `done`, `failed`), `attempts`, `nextAttemptAt`, `lockedUntil` e `lastError`.

**Índices:**

- `{ connectionId: 1, providerPaymentId: 1 }`, único: um trabalho por pagamento e conexão; um novo aviso reabre o mesmo trabalho.
- `{ status: 1, nextAttemptAt: 1 }`: busca dos próximos trabalhos e recuperação de bloqueios vencidos.
- `{ userId: 1, createdAt: -1 }`: manutenção e remoção por conta.

**Retenção:** guarda o último estado por pagamento do provedor; é removida junto com a conta.

## Estratégia de índices

- Os índices são declarados com `schema.index(...)` e criados pelo Mongoose no startup (`autoIndex`). Em bases grandes, a criação ocorre em segundo plano e pode consumir recursos; prefira atualizar em horário de baixa carga e acompanhe os logs.
- Para conferir os índices de uma coleção local:

```sh
docker compose exec mongo mongosh atendia --eval 'db.orders.getIndexes()'
```

- Todo índice novo deve corresponder a um filtro ou ordenação real de rota, job ou webhook. Não crie índices “por precaução”.
- Os índices novos desta revisão são **não únicos**. A criação de um índice único pode falhar no startup se a base existente já tiver duplicidade; a unicidade de `externalId` não é garantida pelo fornecedor em todos os cenários.
- Índices avaliados e não adicionados:
  - `settings.uberCustomerId`: há uma configuração por conta e o webhook já resolve a conta pelo parâmetro `u` na maioria dos casos.
  - `automation_jobs.lockedAt`: o subconjunto `processing` é pequeno e já é filtrado por `status`.
  - `knowledge_suggestion_runs.heartbeatAt`: há poucas execuções retidas por conta.
  - `orders.delivery.updatedAt`: a quantidade de entregas ativas é pequena e o filtro por `delivery.status` já limita a leitura.
  - Busca textual em pedidos e conhecimento: as buscas atuais usam regex por trecho e não aproveitam índices B-tree. Um índice textual exigiria uma decisão específica de análise de linguagem e tamanho.

## Dados sensíveis e backup

- `users.passwordHash` usa Argon2id e `users.sessionHashes` guarda apenas hashes dos tokens.
- `settings` contém segredos da Uber; `push_subscriptions` contém chaves de push; `orders`, `customer_addresses` e `deliveries` contêm dados pessoais (nome, telefone, endereço).
- Nunca logue segredos, tokens, chaves, endereços ou conteúdo sensível.
- O backup dos volumes Docker `mongo_data` e `waha_data` deve ser feito com os serviços parados ou com ferramenta de snapshot consistente. Proteja os arquivos: eles podem conter dados de clientes e sessões do WhatsApp.

## Como manter esta documentação

Ao criar ou alterar uma coleção:

1. Declare o modelo em [apps/api/src/db/models.ts](../apps/api/src/db/models.ts) com nome de coleção explícito e `timestamps: true` quando fizer sentido.
2. Inclua `userId` e garanta o escopo em todas as consultas.
3. Defina os índices necessários em `schema.index(...)` e explique na seção da coleção para qual consulta cada um serve.
4. Atualize a tabela-resumo e a seção `### \`nome_da_colecao\`` neste arquivo.
5. Rode `npm test`: o teste `apps/api/test/db/database.test.ts` falha se uma coleção do Mongoose não estiver documentada.
