# Plano: pedidos pelo WhatsApp com captura pela IA e confirmação humana

**Status:** Fase 1 implementada em 03/12/2026 (captura pela IA e revisão humana). Fase 2 (cotação de entrega) planejada, não implementada.

**Data:** 03/12/2026

**Escopo:** captura de pedidos pela IA, revisão humana e, em fase posterior, cotação de entrega. Não inclui catálogo, pagamento, cálculo de frete na primeira fase nem despacho de entregador.

---

## 1. Resposta curta

**A base de conhecimento sozinha não sustenta um pedido confiável.** Ela é ótima para os *fatos* (área de entrega, taxa fixa, horários, retirada, pagamento, pedido mínimo) e deve continuar sendo a única fonte de informação comercial. Mas ela não:

- guarda um rascunho estruturado entre mensagens (o modelo só vê `historyLimit`, padrão 10, em [engine.ts](../apps/api/src/services/engine.ts#L400-L405));
- garante que itens, entrega/retirada, endereço e horário foram todos coletados;
- entrega ao atendente um registro com campos, em vez de um texto solto;
- cria fila, notificação, status e histórico de pedidos;
- fornece endereço/itens estruturados para uma futura cotação na 99 Entregas ou Uber Direct.

Dá para fazer um **piloto sem código** só com tópicos e Instruções adicionais, mas ele esbarra no limite de esclarecimento (uma vez e depois encaminha, [ai.ts](../apps/api/src/ai.ts#L290-L299)) e não deixa registro. Use-o para validar linguagem e demanda, não como fluxo final.

**Recomendação:** piloto curto sem código (Fase 0) e depois uma Fase 1 com captura estruturada + revisão humana, sem calcular frete ainda. A cotação de entrega vira a Fase 2, atrás de uma interface de provedor.

---

## 2. Objetivo e critérios de sucesso

Permitir que o cliente peça um pedido pelo WhatsApp e que a IA:

1. entenda o pedido e colete **itens, entrega ou retirada, endereço (se entrega) e quando**;
2. apresente um **resumo** e peça a confirmação do cliente;
3. só depois registre o pedido e encaminhe para um atendente humano;
4. nunca invente disponibilidade, preço, taxa ou prazo.

O atendente revisa, corrige se necessário e **confirma ou cancela**, com opção de avisar o cliente pelo WhatsApp.

**Critério de sucesso da Fase 1:** numa conversa real de teste, o cliente consegue fechar um pedido de entrega e uma de retirada; as duas aparecem em **Pedidos** com todos os campos; o atendente confirma uma (com mensagem opcional) e cancela a outra; nada é inventado; e o comportamento atual permanece intacto com a funcionalidade desligada.

---

## 3. Decisões de produto (assumidas; corrija antes da implementação se necessário)

| Tema | Decisão | Motivo |
|---|---|---|
| Itens | Texto livre (descrição + quantidade + observação) | Não existe catálogo no projeto e a especificação atual exclui catálogo/preços. A IA coleta o pedido; o atendente confirma disponibilidade e valores. |
| Preço/total | Fora da Fase 1 | Não há catálogo nem integração de pagamento. A IA não calcula nem promete valores. |
| Frete | Fora da Fase 1 | Regra fixa pode vir da base; taxa variável e cotação entram na Fase 2. |
| Confirmação | Cliente confirma o resumo; depois o atendente confirma o pedido | Reduz erro e mantém o humano como autoridade final. |
| Registro | O pedido só é criada depois do "sim" do cliente | Evita fila de pedidos abandonados no meio da coleta. |
| Edição | Atendente pode editar antes de confirmar | Se o endereço veio errado, o humano corrige sem perder o pedido. |
| Disponibilidade | Ligada/desligada por conta, **padrão desligada** | Mesmo padrão de `automationEnabled`; não muda o comportamento de quem não usa. |
| Onde revisar | Nova página **Pedidos**; a conversa mostra um aviso com atalho | A conversa continua sendo o contexto; a página é a fila de trabalho. |
| Cobrança/despacho | Fora deste plano | Fase 3 futura; não entra agora. |

---

## 4. O que a base de conhecimento resolve (e o que precisa de código)

| Precisa de... | Base de conhecimento | Código |
|---|---|---|
| Dizer área de entrega, horários, retirada, pagamento, pedido mínimo | Sim | — |
| Dizer taxa fixa, se existir | Sim (como fato) | — |
| Perguntar itens/entrega/endereço/horário | Ajuda no texto, mas é frágil | Prompt + schema + rascunho |
| Lembrar o pedido depois de 10 mensagens | Não | `orderDraft` persistido |
| Saber o que falta | Não | Cálculo no servidor |
| Resumo antes de registrar | Não garante | Estado `confirming` + resumo |
| Fila, status, notificação e histórico | Não | Collection `orders` + página + push |
| Endereço/itens para cotar frete | Não | Campos estruturados do pedido |

**Tópicos recomendados (conteúdo real, sem inventar):** "Como fazer um pedido", "Entrega: área, taxa e prazos", "Retirada na loja", "Horários de preparo", "Formas de pagamento", "Pedido mínimo" e "Alteração ou cancelamento". As categorias iniciais já incluem **Pedidos** e **Entrega** ([categories.ts](../apps/api/src/categories.ts#L1-L12)); use-as. A IA não deve prometer taxa variável como se fosse fixa. A aba **Pedidos** oferece atalhos para esses tópicos: o formulário do Conhecimento abre com título, categorias, perguntas e palavras-chave preenchidos; informações que dependem da loja (horário, taxa, formas de pagamento) ficam em branco para preenchimento.

---

## 5. Fluxo conversacional e máquina de estados

```text
Cliente pede pedido
        │
        ▼
IA coleta (1 pergunta por mensagem)
  itens → entrega/retirada → endereço (se entrega) → quando
        │
        ├── incompleto ──────────────► segue coletando (orderDraft.stage=collecting)
        │
        ▼ completo
IA apresenta resumo e pergunta "está correto?"
        │
        ├── cliente corrige ─────────► volta a coletar/atualiza
        ├── cliente desiste ─────────► limpa rascunho
        ▼ cliente confirma
Servidor cria Order(status=AWAITING_REVIEW)
  + envia mensagem final da IA
  + handoff para WAITING_HUMAN (sem mensagem genérica duplicada)
  + notificação persistida + push
        │
        ▼
Atendente revisa em Pedidos
  ├── edita e confirma ──► CONFIRMED (+ mensagem opcional ao cliente) ──► COMPLETED (finaliza)
  └── cancela ───────────► CANCELED (+ mensagem opcional ao cliente)
```

Regras de segurança no servidor (não confiar só no texto da IA):

- **Nunca** criar `Order` com campos obrigatórios faltando.
- `intent=confirm` com campos faltando → não cria; envia uma pergunta determinística pelo próximo campo.
- `intent=confirm` só vale após o resumo (`stage=confirming`) e com todos os campos.
- `intent=cancel` limpa o rascunho e não crio pedido.
- Se a IA encaminhar no meio da coleta, o rascunho permanece na conversa para consulta do atendente; não vira `Order`.
- Rascunho com mais de 24 h é descartado na próxima mensagem (evita rascunho zumbi).
- Encerrar a conversa limpa o rascunho; assumir não limpa.

---

## 6. Modelo de dados

### 6.1 `Settings` (por conta) — [models.ts](../apps/api/src/db/models.ts#L29-L78)

| Campo | Tipo | Padrão | Uso |
|---|---|---|---|
| `ordersEnabled` | boolean | `false` | Liga a captura de pedidos |
| `orderDeliveryEnabled` | boolean | `true` | Permite entrega |
| `orderPickupEnabled` | boolean | `true` | Permite retirada |
| `orderReceivedMessage` | string (1000) | mensagem de registro com `{{resumo}}` opcional | Enviada pela IA ao registrar o pedido |
| `orderConfirmedMessage` | string (1000) | mensagem curta em PT-BR | Enviada ao confirmar, se o atendente escolher notificar |
| `orderCanceledMessage` | string (1000) | mensagem curta em PT-BR com `{{motivo}}` opcional | Enviada ao cancelar, se o atendente escolher notificar |

Validação: se `ordersEnabled`, pelo menos entrega ou retirada precisa estar habilitada.

### 6.2 `Conversation.orderDraft` (rascunho efêmero)

```ts
type OrderDraft = {
  id: string;                 // UUID; idempotência da criação
  items: { description: string; quantity: string; notes: string }[];
  fulfillment: 'UNKNOWN' | 'DELIVERY' | 'PICKUP';
  address: {
    street: string; number: string; complement: string; neighborhood: string;
    city: string; state: string; postalCode: string; reference: string;
  };
  scheduleText: string;       // como o cliente falou ("amanhã às 18h", "o quanto antes")
  scheduledFor?: Date;        // ISO com fuso, quando inequívoco
  notes: string;
  stage: 'collecting' | 'confirming';
  updatedAt: Date;
};
```

Obrigatórios para completar: ao menos 1 item; `fulfillment`; se `DELIVERY`, `street`, `number`, `city`; `scheduleText`. Opcionais: bairro, complemento, UF, CEP, referência, observações, `scheduledFor`; a UF padrão é MS. Quando a cotação Uber está pronta, a UF da loja (MS por padrão) é assumida e CEP e bairro são pedidos uma única vez como recomendados; se o cliente não souber, o pedido segue e a equipe completa antes de cotar.

Normalização de `fulfillment`: se só entrega está habilitada, `UNKNOWN` vira `DELIVERY`; se só retirada, vira `PICKUP`. Se o cliente insistir numa opção desabilitada, a IA deve encaminhar — o servidor não troca a escolha dele em silêncio.

### 6.3 `Order` (collection `orders`, `timestamps: true`)

| Campo | Observação |
|---|---|
| `userId`, `chatId` | Escopo obrigatório; toda query filtra `userId`. `conversationId` existe nos pedidos do WhatsApp e fica ausente nos pedidos de simulação |
| `draftId` | Único por `userId` + `draftId`; impede duplicata em retry de job |
| `origin` | `whatsapp` (padrão) ou `simulation`; identifico pedidos de teste |
| `status` | `AWAITING_REVIEW` → `CONFIRMED` ou `CANCELED`; `CONFIRMED` → `COMPLETED` |
| `items`, `fulfillment`, `address`, `scheduleText`, `scheduledFor`, `notes` | Cópia do rascunho no momento da confirmação |
| `summary` | Texto determinístico em PT-BR, usado na revisão e na busca |
| `confirmedAt`, `completedAt`, `canceledAt`, `cancelReason` | Transições e motivo do cancelamento |

Índices: `{ userId, status, createdAt }`, `{ userId, chatId, createdAt }`, `{ userId, draftId }` único.

**Sem coleção nova de mensagens.** O pedido guarda apenas o pedido estruturado; o histórico continua no WAHA. Endereço é dado pessoal: não logar, não expor em push e apagar junto com a conta.

### 6.4 `Simulation.orderDraft`

Mesmo subdocumento, para testar a coleta na simulação. Ao concluir, a simulação cria uma `Order` de teste com `origin: 'simulation'` e uma notificação claramente marcada como "Simulação", mas **não envia mensagens ao WhatsApp**. A confirmação ou o cancelamento do pedido de teste exibe no chat da simulação o aviso configurado para o cliente, sem envio real, e devolve a simulação para a IA quando ela estava aguardando atendente. Limpar a simulação apaga esses pedidos e notificações de teste.

---

### 6.5 `CustomerAddress` (collection `customer_addresses`)

Guarda o último endereço de entrega informado pelo cliente, por `userId` + `chatId`, com índice único. É carregado no contexto da IA e usado para preencher o rascunho quando o cliente não informa um novo endereço. Se ainda não existir, o endereço do último pedido de entrega da conversa é importado. É atualizado quando um pedido de entrega é registrado e apagado junto com a conta (CLI) e ao limpar a simulação. Endereço é dado pessoal: não logar, não expor em push e manter escopo por conta.

## 7. IA: schema, prompt e contexto

### 7.1 Schema de decisão — [ai.ts](../apps/api/src/ai.ts#L24-L58)

Adicionar `action: 'order'` e o objeto `order` ao schema estrito:

```ts
order: {
  intent: 'none' | 'collect' | 'confirm' | 'cancel';
  items: { description: string; quantity: string; notes: string }[];
  fulfillment: 'UNKNOWN' | 'DELIVERY' | 'PICKUP';
  address: { street; number; complement; neighborhood; city; state; postalCode; reference };
  scheduleText: string;
  scheduledFor: string; // ISO 8601 com offset ou vazio
  notes: string;
}
```

- Campos com `default` no zod para que respostas antigas/sem `order` continuem válidas (os testes atuais não enviam `order`).
- O JSON Schema estrito precisa listar `order` e todos os campos aninhados; os helpers existentes (**response-healing**, `provider.require_parameters`) continuam.
- Corrigir o limite de tokens: hoje o branch `decision` fixa `max_completion_tokens: 1024` e ignora a opção; usar `options.maxCompletionTokens ?? 1024` e passar **1600** quando pedidos estiverem ativos.
- `validKnowledgeSources` continua valendo só para `reply`; `order` não exige `knowledgeIds`.
- O guard de `clarify` (máximo 1) **não** se aplica à coleta de pedido.

### 7.2 Prompt de sistema (bloco condicional)

Inserir antes de `Tópicos:` somente quando `ordersEnabled`:

- detecte intenção de pedido; dúvida sobre entrega/horário/preço continua `reply`;
- use a base para fatos; **nunca invente** produto, disponibilidade, preço, taxa, prazo ou política;
- preencha `items` com a **lista completa acumulada**, não só o item novo;
- pergunte **um campo por mensagem**, de forma curta, e não repita o que já está no rascunho;
- endereço: se houver endereço já informado anteriormente no contexto, use-o e não pergunte de novo; se o cliente informar um novo, atualize. Peça rua, número e cidade; com a cotação Uber pronta, assuma a UF da loja (MS por padrão) e peça uma vez CEP e bairro, e complemento somente se for apartamento; referência não deve ser perguntada;
- `scheduleText` sempre que o cliente disser quando; `scheduledFor` só quando a data/hora for inequívoca, em ISO com o fuso `BUSINESS_TIME_ZONE`;
- se só uma modalidade estiver habilitada, não ofereça a outra;
- quando completo, apresente resumo (itens, entrega/retirada, endereço, quando) e pergunte se está correto, com `intent=collect`;
- só use `intent=confirm` após o cliente confirmar; nessa mensagem, diga que **registrou e encaminhou para confirmação de um atendente**, nunca que já está confirmada, paga ou a caminho;
- `intent=cancel` se desistir;
- não peça pagamento nesta etapa; se perguntarem, responda pela base ou encaminhe;
- durante a coleta, ignore a regra de "esclarecer no máximo uma vez";
- o objeto `order` é a fonte da verdade; mantenha os dados já registrados.

### 7.3 Contexto do usuário

Acrescentar à mensagem `user`:

```text
Pedido em andamento: { ...rascunho atual... }
Pedido existente mais recente: { status, summary, cancelReason, createdAt }
Endereço já informado anteriormente: "Rua ..., 120, Centro, Campo Grande"
Campos obrigatórios faltantes: ["fulfillment", "address.number", ...]
```

Assim a coleta sobrevive ao limite de histórico. O `stage` (`collecting`/`confirming`) informa se o cliente está confirmando o resumo. O pedido existente é usado só para consultas de andamento/status, nunca como rascunho.

### 7.4 Por que não function calling agora

O projeto já é construído em cima de `response_format: json_schema` + `response-healing`, com uma decisão por mensagem. Adicionar ferramentas exigiria loop de execução, persistência de tool calls e outro estado. O objeto `order` no schema existente é a menor mudança que mantém uma chamada por mensagem. Se a Fase 2 precisar de catálogo/cotação em tempo real, reavalie ferramentas.

### 7.5 Fallback determinístico

Se a IA devolver `order` com mensagem vazia, ou `confirm` com campos faltando, o servidor usa uma pergunta curta por campo ("Qual o número do endereço?", "Para quando você quer receber?"). Isso evita confirmação falsa e mantém o fluxo andando.

---

## 8. Backend

### 8.1 Novo módulo `apps/api/src/services/orders.ts`

Sem dependência de `models`/`ai` (evita ciclo), exporta:

- zod do objeto `order` da IA (`orderDecisionSchema`) e do update do atendente (`orderUpdateSchema`, com entrega exigindo endereço);
- schemas Mongoose dos subdocumentos (usados em `models.ts`);
- `emptyOrderDraft`, `mergeOrderDraft`, `missingOrderFields`, `isOrderComplete`, `buildOrderSummary`;
- `orderNotification(order)`;
- normalização de itens e validação de `scheduledFor` (exige offset ou `Z`).

### 8.2 Engine — [engine.ts](../apps/api/src/services/engine.ts)

No `processJob` (L372–536), antes do bloco de reply:

1. carregar `CustomerAddress` da conversa e montar `orderContext` com `settings`, `c.orderDraft` e o endereço salvo (se `ordersEnabled`);
2. `decide(..., orderContext)`;
3. `action === 'order'`:
   - depois do merge, preencher o rascunho com o endereço salvo quando o cliente não informar outro;
   - `intent=cancel` → limpa rascunho, envia mensagem, sem handoff;
   - incompleto → envia mensagem, persiste rascunho com `stage=collecting`, `lastHandledMessageId` e `pendingMessageIds` limpos;
   - completo e `confirm` → valida mensagem, faz upsert idempotente da `Order` por `draftId`, salva o endereço atualizado em `CustomerAddress` quando for entrega, envia a mensagem final (`orderReceivedMessage` com `{{resumo}}`) e chama o handoff;
   - completo e `collect` → persiste `stage=confirming`, envia o resumo, sem handoff.

O handoff ([engine.ts](../apps/api/src/services/engine.ts#L617-L664)) ganha opções: `sendNotice` (para não duplicar a mensagem final; enviar `unavailableMessage` só fora do horário), `notification`/`kind: 'order'` e limpeza do `orderDraft`. Emitir `handoff.requested` com `kind:'order'` (mantém o contador da inbox) e `order.created`.

`close()` limpa `orderDraft` via `$unset`; `takeover()` mantém; `markFailedJobHandoff` continua como fallback (o pedido já criado fica na fila).

### 8.3 Rotas — [main.ts](../apps/api/src/main.ts)

Seguir o padrão de `schema(...)`, `id(req)`, zod e `mongoose.isValidObjectId`. Erros de negócio com `reply.code(404/409)` e mensagem em PT-BR (o error handler trata `statusCode < 500`).

| Rota | Função |
|---|---|
| `GET /api/orders` | Lista por `status`, `search` e `cursor`; 10 por página; retorna `items` + `nextCursor`; busca em telefone, nome do contato, resumo, itens, endereço, número amigável e ID completo |
| `PATCH /api/orders/:id` | Edita itens/entrega/endereço/horário/observações enquanto `AWAITING_REVIEW`; recalcula `summary`; limpa `scheduledFor` se o texto de horário mudar |
| `POST /api/orders/:id/confirm` | `AWAITING_REVIEW` → `CONFIRMED`; `{ notify: boolean }`; envia `orderConfirmedMessage` com rodapé se a conversa estiver em modo humano; retorna `noticeSent:false` se o envio falhar, sem desfazer a confirmação; devolve a conversa `WAITING_HUMAN` para `AI` |
| `POST /api/orders/:id/cancel` | `AWAITING_REVIEW` → `CANCELED`; `{ notify: boolean, reason?: string }`; grava `cancelReason`, envia `orderCanceledMessage` (com `{{motivo}}` substituído; sem motivo, remove a linha) nas mesmas condições da confirmação e devolve a conversa `WAITING_HUMAN` para `AI` |
| `POST /api/orders/:id/complete` | `CONFIRMED` → `COMPLETED`; grava `completedAt`; não envia mensagem ao cliente |
| `DELETE /api/orders/:id` | Exclui pedido `CONFIRMED`, `COMPLETED` ou `CANCELED`; `AWAITING_REVIEW` retorna 409 |

`GET /api/conversations` ([main.ts](../apps/api/src/main.ts#L706-L745)) passa a incluir `conversation.order` (último pedido `AWAITING_REVIEW`/`CONFIRMED`) para o aviso na conversa; ao finalizar ou cancelar, o aviso desaparece. `suggest-reply` passa o rascunho ao `suggest` para sugestões coerentes.

### 8.4 Notificação

`orderNotification(order, contactName)`:

```ts
{
  title: 'Novo pedido para confirmar',
  body: `Cliente ${contactName || phone} enviou um pedido. Abra o painel para revisar.`,
  chatId,
  tag: `order-${order._id}`,
  url: `/?chat=${encodeURIComponent(chatId)}#inbox`
}
```

O `Conversation.contactName` é atualizado a partir do nome do remetente no payload do WAHA (`notifyName`/`pushName`); a notificação usa o nome e cai para o número se ele não existir. Sem itens/endereço no push (privacidade em tela de bloqueio). Persistir com `createNotification(userId, push, 'order')` ([notifications.ts](../apps/api/src/services/notifications.ts#L24-L32)) e enviar push como já é feito no handoff.

### 8.5 Simulação — [simulation.ts](../apps/api/src/services/simulation.ts)

`decide` recebe o contexto e o `orderDraft` da simulação; ao completar e confirmar, cria uma `Order` de teste com `origin: 'simulation'`, gera notificação e push com o prefixo "Simulação", define `state='WAITING_HUMAN'`, limpa o rascunho e acrescenta a mensagem final com `action:'order'`. O pedido de teste aparece em Pedidos com o selo **Teste** e pode ser editado, confirmado ou cancelado; a confirmação e o cancelamento não enviam WhatsApp, mas exibem no chat da simulação o aviso configurado para o cliente. Ao limpar a simulação, o pedido e a notificação de teste são removidos.

### 8.6 CLI e dados

Adicionar `Order.deleteMany(filter)` ao `user:delete` ([cli.ts](../apps/api/src/cli.ts#L94-L107)). Documentar `orders` na lista de collections do [STATUS](STATUS-IMPLEMENTACAO.md).

---

## 9. Frontend

### 9.1 Navegação e página

- [pages.ts](../apps/web/src/config/pages.ts): adicionar `orders` ("Pedidos", subtítulo "Acompanhe e confirme os pedidos da IA."). O item de menu só é exibido quando `settings.ordersEnabled`; a rota direta é redirecionada ao Início quando a captura está desligada.
- [App.vue](../apps/web/src/App.vue): item de menu com ícone `Package` entre Conversas e Conhecimento; branch `<OrdersPage v-else-if="page === 'orders'" />`.
- `apps/web/src/pages/OrdersPage.vue` (novo): filtros de status em chips roláveis no mobile, busca com debounce por número, ID, cliente, telefone, item ou endereço, atualização com ícone, skeleton, erro com retry, vazio com limpar filtros e paginação por “Carregar mais”.
- `apps/web/src/components/orders/OrderCard.vue` (reescrito): layout em linhas (cabeçalho, fatos, detalhes e rodapé), sem coluna fixa que fica vazia no desktop. Número e ID copiáveis, endereço/telefone copiáveis, detalhes recolhíveis no mobile e no desktop, blocos de cotação e entrega com progresso/entregador e CTA principal conforme o próximo passo + menu “Mais ações” para o restante.
- `apps/web/src/components/orders/OrderConfirmDialog.vue`: prévia de `orderConfirmedMessage`, CTA único “Confirmar pedido” e toggle “Avisar o cliente pelo WhatsApp” (ligado por padrão, lembrado na sessão); sem os três botões antigos.
- `apps/web/src/components/orders/OrderCancelDialog.vue`: motivo, CTA único “Cancelar pedido” e o mesmo toggle de aviso, com prévia condicional.
- `apps/web/src/pages/DeliveriesPage.vue` e `components/delivery/DeliveryCard.vue`: lista unificada mobile-first com chips de status, busca, cópia de número/ID/endereço, progresso da entrega, entregador e menu de ações; “Ver pedido” leva à fila de Pedidos filtrada.- `apps/web/src/components/orders/OrderCancelDialog.vue` (novo): campo de motivo com opções rápidas (sem estoque, fora da área, cliente desistiu, endereço incorreto, pagamento não confirmado), prévia de `orderCanceledMessage` com `{{motivo}}` (sem motivo, a linha desaparece) e ações compactas "Sem avisar" / "Avisar e cancelar"; em pedidos de simulação o aviso aparece só no chat da simulação, sem envio ao WhatsApp.
- `apps/web/src/components/orders/OrderEditDialog.vue`: formulário de itens (linhas com adicionar/remover), modalidade, endereço, horário e observações; validação local + servidor; salvar com spinner e toast.

### 9.2 Controlador — [useAppController.ts](../apps/web/src/composables/useAppController.ts)

Adicionar `orders`, `ordersLoading`, `ordersError`, filtro/busca, `loadOrders`, `confirmOrder`, `cancelOrder`, `updateOrder`, estado do diálogo; tratar eventos WS `order.created`/`order.updated` (recarregar a fila) e `handoff.requested` com `kind:'order'` (toast "Novo pedido aguardando confirmação" e contador). `setPage('orders')` carrega a fila. Exportar `formatWhatsappPhone` para os cards. A preferência de aviso ao cliente é lembrada na sessão (`orderNoticeDefault`); `openOrderSearch` leva de Entregas para a fila de Pedidos já filtrada.

### 9.3 Conversa — [InboxChatArea.vue](../apps/web/src/components/inbox/InboxChatArea.vue)

Aviso compacto acima das mensagens quando `selected.conversation.order` existir: status + primeira linha do resumo + botão **Revisar** (`setPage('orders')`). Sem confirmar dentro da conversa; a revisão fica na página, evitando duplicar o diálogo.

### 9.4 Configurações

- Nova aba **Pedidos** em [SettingsPage.vue](../apps/web/src/pages/SettingsPage.vue) com `apps/web/src/components/settings/OrdersSettingsPanel.vue`: liga/desliga, entrega/retirada (pelo menos uma), mensagens de registro (`{{resumo}}` opcional), confirmação e cancelamento, além do atalho para o Conhecimento.
- Entrar no `saveTabs`; validação local antes de salvar; nenhum texto de funcionalidade futura.
- [NotificationDrawer.vue](../apps/web/src/components/NotificationDrawer.vue): ícone `Package` quando `kind === 'order'`.

### 9.5 Demo (obrigatório pelo [AGENTS.md](../AGENTS.md))

- [demo/data.ts](../apps/web/src/demo/data.ts): `DemoOrder`, `initialOrders` (3–4 fixtures usando chats existentes, dados fictícios, sem PII real), campos novos em `DemoSettings`/`initialSettings`, uma notificação `order` opcional.
- [demo/api.ts](../apps/web/src/demo/api.ts): `GET /orders` com filtro/busca (número e ID incluídos)/paginação, `PATCH /orders/:id`, `POST /orders/:id/confirm|cancel`; incluir `conversation.order` em `/conversations`; manter o formato de erro `{ error }` e os status. A lista de entregas inclui uma avulsa fictícia em rota para demonstrar o card unificado.
- A simulação do demo continua com respostas canned; a página e as configurações são o showcase. Documentar essa limitação no próprio mock.

---

## 10. Testes e aceite

**Testes unitários (vitest, sem Mongo):**

- `apps/api/test/services/orders.test.ts` (novo): merge (itens acumulados, endereço parcial, troca de horário limpa `scheduledFor`), reaproveitamento do endereço salvo sem misturar um novo, campos faltantes para entrega/retirada, opção única, resumo, validação de ISO, update do atendente (entrega exige endereço) e substituição de `{{motivo}}` na mensagem de cancelamento.
- [aiDecision.test.ts](../apps/api/test/aiDecision.test.ts): schema estrito inclui `order`; bloco de pedido só aparece quando habilitado; contexto com rascunho e campos faltantes; ação `order` aceita; respostas antigas sem `order` continuam passando; limite de tokens.
- [notifications.test.ts](../apps/api/test/notifications.test.ts): payload de pedido sem endereço/itens e com deep link correto.
- Simulação: decisão `order` completa → `WAITING_HUMAN` e rascunho limpo (com fetch mockado).

**Manual/smoke:**

- Simulação: conversa de entrega e de retirada, incluindo correção e desistência.
- Fluxo real com número de teste: pedido criado, notificação, revisão, edição, confirmação com/sem aviso, cancelamento.
- `scripts/integration-smoke.mjs`: criar uma `Order` temporária e exercitar `GET/PATCH/confirm/cancel` na API compilada; remover os dados.
- Mobile 390×844, teclado, foco, `aria-label`, botões com ícones e loading.
- Builds: `VITE_DEMO=true npm run build -w @atendia/web` e `npm run build -w @atendia/web`.

**Comandos obrigatórios ao final:** `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

**Executado em 03/12/2026:** lint, typecheck, 110 testes e build passaram; o fluxo de coleta, o reaproveitamento de endereço e as rotas de revisão foram exercitados na API local com um usuário temporário e OpenRouter real, sem enviar mensagens ao WhatsApp. A homologação com um número real segue pendente; a conta principal já tem tópicos de entrega/retirada, faltando percorrer o fluxo de pedido com essa base.

---

## 11. Fase 2 — cotação de entrega (planejada, não implementar agora)

**Escopo:** calcular frete por endereço e mostrar ao atendente na revisão. **Sem** despachar entregador, sem pagamento e sem prometer valor no chat na primeira versão.

### 11.1 Pré-requisito de negócio (gate)

- **Uber Direct:** API oficial, sandbox, cotação e criação de entrega; exige conta Uber for Business/Direct, cartão e piloto com lojas reais ([visão geral](https://developer.uber.com/docs/deliveries/overview), [termos](https://www.uber.com/legal/document/?name=uber-direct-api-terms-and-conditions&country=brazil&lang=pt-br)).
- **99 Entregas:** a cotação existe no painel/parceiros (ex.: [BeeFood](https://ajuda.beefood.com.br/99-entrega)), mas o acesso à API costuma ser solicitado/liberado comercialmente; há relatos de falta de resposta e o portal 99Food é para parceiros aprovados ([portal](https://developer-food.99app.com/pt-BR/home), [documentação de parceiro](https://docs.nekt.com/sources/99food)). **Não** assumir API self-service.

**Decisão:** desenhar a interface de provedor e começar pelo que tiver conta aprovada. Tecnicamente, Uber Direct é o caminho de menor risco por ter sandbox documentado; 99 fica como segundo adaptador.

### 11.2 Arquitetura

- `apps/api/src/delivery/types.ts`: `DeliveryQuoteInput` (endereço da loja, endereço de entrega, pacote, valor declarado, janela), `DeliveryQuote` (provedor, id externo, valor em centavos, moeda, ETA, distância, expiração).
- `apps/api/src/delivery/uberDirect.ts` e `delivery/99.ts`: OAuth/client credentials, cache de token, `quote()`. Sem despacho nesta fase.
- `delivery/index.ts`: `getProvider`, `isProviderConfigured`.
- Configuração: `deliveryQuoteEnabled` e `storeAddress` por conta; Customer ID, Client ID e Client Secret da Uber Direct na própria conta. O Client Secret é write-only: a API não o devolve no GET; deixar o campo vazio no PUT mantém o valor atual. O token OAuth é cacheado no servidor.
- `Order.quote`: provedor, valor em centavos, moeda, ETA, distância, id externo, `quotedAt`, `expiresAt`; nunca float para dinheiro.
- No fluxo de pedido, a cotação só é calculada e enviada quando a entrega está habilitada (`orderDeliveryEnabled`) e o rascunho é de entrega. Com retirada ou entrega desabilitada, nenhum valor de frete é exibido ao cliente, mesmo que a cotação Uber esteja configurada.
- Rota `POST /api/orders/:id/quote` (rate limit próprio): valida endereço/entrega, chama o provedor, salva a cotação e devolve. Falha não bloqueia o pedido; mensagens em PT-BR.
- UI: botão **Calcular entrega** no card, com valor/ETA/expiração; **Recalcular**; cotação expirada aparece como expirada e não deve ser tratada como atual. Nada é enviado ao cliente automaticamente.
- Privacidade: enviar ao provedor só o mínimo; nunca logar endereço ou credenciais; logar id do pedido e status HTTP.
- Testes: adaptadores com fetch mockado (sucesso, 401, 429, timeout, endereço inválido, fora de área) e UI com cotação expirada.

**Implementado em 03/12/2026:** aba **Entrega**, credenciais write-only, endereço de retirada, adaptador Uber Direct com OAuth e cache, rotas de cotação por pedido/endereço, cotação no fluxo de pedido via WhatsApp, card com valor/ETA/validade, página **Entregas** e somente Uber Direct na interface (o card da 99 foi removido). Também entrou a solicitação de entrega após pagamento confirmado, acompanhamento por polling, avisos ao cliente e finalização automática do pedido quando a Uber marca como entregue, além da **entrega avulsa** na tela Entregas. O endereço usa sugestões do OpenStreetMap/Nominatim com agrupamento de segmentos repetidos da mesma rua; o WhatsApp do destinatário tem máscara; e as falhas da Uber mostram o motivo retornado quando disponível. O formulário e a API limitam a 20 kg por volume, exigem embalagem/descrição e recusam itens proibidos; a entrega de pedido também pede o peso antes de solicitar, e os cards de provedor exibem as condições da Uber. Webhooks assinados e 99 seguem pendentes. O modo **Robo Courier** permite testar os status com credenciais de teste da Uber. A Fase 3 iniciou com webhook assinado, cancelamento, exclusão de histórico, atualização manual, exibição do entregador/veículo, notificações configuráveis por evento e canal (equipe/app e cliente/WhatsApp), lista unificada de entregas com busca/filtro e números amigáveis e cotação com endereço estruturado.

### 11.3 Aceite da Fase 2

Um pedido de entrega com endereço completo recebe cotação de valor e ETA; o atendente vê e recalcula; cotação expirada é sinalizada; falha do provedor não impede confirmar/cancelar; nenhum valor é inventado pela IA.

---

## 12. Fase 3 — despacho e acompanhamento (fora deste plano)

Criação da entrega no provedor, webhooks assinados, status (coletado/em rota/entregue), cancelamento e rastreio. Exige decisão de produto sobre quem paga o frete e quando despachar. Não entra agora.

---

## 13. Riscos e mitigação

| Risco | Mitigação |
|---|---|
| Schema JSON estrito falhar com objeto aninhado | Defaults no zod, response-healing já ativo, limite de 1600 tokens, testes com o modelo real configurado, fallback determinístico |
| IA confirmar sem todos os campos | Servidor calcula faltantes e ignora `confirm` incompleto; nunca cria `Order` inválida |
| Contexto de 10 mensagens perder o pedido | `orderDraft` no prompt e persistido no Mongo |
| Conflito com a regra de "esclarecer uma vez" | Ação `order` é isenta; prompt explícito |
| IA inventar taxa/prazo/disponibilidade | Prompt + guarda de preço existente + resumo sem valores; base é a única fonte de fatos |
| Retry de job criar dois pedidos | `draftId` único + upsert idempotente |
| Envio incerto no WhatsApp | Mantém a semântica atual de `sendStarted`; o pedido já criado fica na fila para revisão |
| Endereço/dados pessoais | Push sem detalhes, sem log de endereço, escopo por `userId`, exclusão junto com a conta; o último endereço fica em `customer_addresses` apenas para reaproveitamento |
| Cliente cancelar/mudar depois do handoff | Atendente edita o pedido antes de confirmar |
| 99 sem API acessível / custo Uber | Gate comercial na Fase 2; interface de provedor independente; cotação só no painel |
| Escopo do MVP | Registrar a extensão neste documento; atualizar a especificação e o README quando a Fase 1 for aprovada |

---

## 14. Sequência de execução e esforço indicativo

| Etapa | Entrega | Esforço* |
|---|---|---|
| Fase 0 | Tópicos reais + Instruções adicionais + 10 conversas de teste; decidir textos e campos | 1–2 dias |
| Fase 1.1 | Modelo, `orders.ts`, schema/prompt, engine, simulação, testes de lógica | 2–3 dias |
| Fase 1.2 | Rotas, notificação, fila/página, edição/confirmação, configurações | 3–4 dias |
| Fase 1.3 | Aviso na conversa, demo, documentação, QA mobile e builds | 1–2 dias |
| Fase 2 | Cotação Uber/99, configurações, UI, testes | 5–10 dias + aprovação do provedor |
| Fase 3 | Despacho/status/webhooks | 10+ dias |

\* Uma pessoa familiarizada com o repositório, sem contar homologação com WhatsApp real e aprovação comercial dos provedores.

**Ordem recomendada:** Fase 0 → validar textos → Fase 1 → usar por alguns dias → só então Fase 2. Não comece pela cotação: sem o pedido estruturado, a cotação não tem entrada confiável.

---

## 15. Arquivos afetados

**Backend (existentes):** [ai.ts](../apps/api/src/ai.ts), [engine.ts](../apps/api/src/services/engine.ts), [models.ts](../apps/api/src/db/models.ts), [main.ts](../apps/api/src/main.ts), [simulation.ts](../apps/api/src/services/simulation.ts), [notifications.ts](../apps/api/src/services/notifications.ts), [cli.ts](../apps/api/src/cli.ts).

**Backend (novos):** `apps/api/src/services/orders.ts`, `apps/api/test/services/orders.test.ts`.

**Frontend (existentes):** [App.vue](../apps/web/src/App.vue), [pages.ts](../apps/web/src/config/pages.ts), [SettingsPage.vue](../apps/web/src/pages/SettingsPage.vue), [InboxChatArea.vue](../apps/web/src/components/inbox/InboxChatArea.vue), [NotificationDrawer.vue](../apps/web/src/components/NotificationDrawer.vue), [useAppController.ts](../apps/web/src/composables/useAppController.ts), [demo/api.ts](../apps/web/src/demo/api.ts), [demo/data.ts](../apps/web/src/demo/data.ts), [style.css](../apps/web/src/style.css).

**Frontend (novos):** `pages/OrdersPage.vue`, `components/orders/OrderCard.vue`, `components/orders/OrderConfirmDialog.vue`, `components/orders/OrderEditDialog.vue`, `components/settings/OrdersSettingsPanel.vue`.

**Docs:** este documento, [README.md](../README.md), [STATUS-IMPLEMENTACAO.md](STATUS-IMPLEMENTACAO.md), [ATENDIA_ESPECIFICACAO_MVP.md](ATENDIA_ESPECIFICACAO_MVP.md). Fase 2: `.env.example`, `.env.prod.example`, README.

---

## 16. Fora de escopo (explícito)

- Catálogo de produtos, estoque, preços por item, total do pedido e pagamento.
- Cálculo de frete na Fase 1.
- Despacho de entregador, rastreio e webhooks de status (Fase 3).
- Criar pedido real a partir da simulação; a simulação cria apenas um pedido de teste, apagado ao limpar a simulação. Rascunhos incompletos não viram `Order`.
- Exclusão de pedidos pela interface (só junto com a conta, via CLI).
- Múltiplos atendentes/RBAC e edição de pedido já confirmado.
- Alterar o comportamento atual quando `ordersEnabled` estiver desligado.

---

## 17. Status de implementação e próximos passos

**Implementado na Fase 1 (03/12/2026):**

- Modelo `Order` (collection `orders`), rascunho em `Conversation`/`Simulation`, configurações, CLI e testes.
- Extração estruturada dedicada em paralelo à conversa, prompt de pedido, resumo, confirmação do cliente e handoff com notificação.
- Rotas `GET/PATCH /api/orders`, `POST /api/orders/:id/confirm|cancel` (com aviso opcional), `POST /api/orders/:id/complete|quote`, `GET /api/deliveries`, enriquecimento de `/api/conversations` e sugestão de resposta com rascunho.
- Mensagens de registro, confirmação e cancelamento configuráveis; último endereço de entrega salvo e reaproveitado por conversa; conversa volta para a IA após confirmar ou cancelar; avisos de inatividade condicionados à automação ativa.
- Página **Pedidos**, filtros, busca, edição, confirmação com aviso opcional, cancelamento, aviso na conversa, ícone de notificação e aba de configurações. Na inbox, conversas aguardando atendente têm **Assumir** e **Encerrar** (encerra em um clique, usando o mesmo encerramento). Pedidos confirmados têm **Finalizar**; a IA consulta o pedido mais recente para responder andamento/status e detalhes.
- Repaginação mobile-first de **Pedidos** e **Entregas** (03/12/2026): cards em linhas sem coluna vazia no desktop, cópia de número/ID/telefone/endereço, busca por número e ID, CTA principal por próximo passo + menu “Mais ações”, título/subtítulo na toolbar do app, detalhes recolhíveis no mobile e no desktop, listas com 10 itens iniciais e “Carregar mais”, toggle único de aviso ao cliente, menu de ações da entrega e “Ver pedido” cross-link. A lista de entregas da API passou a devolver número, itens, endereço, modalidade e motivo de cancelamento.
- Simulação e modo demonstração atualizados; documentação revisada.

**Pendências para aceite completo:**

1. Homologar o fluxo com um número de WhatsApp real (envio, handoff, confirmação e cancelamento).
2. Percorrer o fluxo de pedido com a base de conhecimento da conta principal (que já tem tópicos de entrega/retirada) e ajustar textos/regras.
3. Homologar a cotação Uber Direct com credenciais reais; a 99 está fora da interface neste momento e o despacho/rastreio é Fase 3.

**Fase 2 (cotação de entrega):** implementada para Uber Direct; a 99 está fora da interface neste momento e o despacho/rastreio é Fase 3.
