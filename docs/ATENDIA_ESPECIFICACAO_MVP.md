# ATENDIA — Especificação funcional e técnica do MVP

**Versão:** 1.1 — consolidada em 17/11/2026  
**Status:** pronta para iniciar implementação, com prova de viabilidade do empacotamento Windows como primeira etapa obrigatória.  
**Objetivo:** ferramenta local de atendimento ao cliente via WhatsApp, com respostas automáticas fundamentadas em base de conhecimento, transcrição de áudio, transferência para humano e painel de conversas.  
**Público inicial:** comércio familiar; não é um CRM comercial completo nem um SaaS multiempresa.

> **Instrução ao agente implementador:** tratar este documento como fonte de verdade para requisitos. Implementar incrementalmente, manter a aplicação executável após cada etapa, documentar qualquer limitação técnica confirmada e não substituir silenciosamente requisitos. Não acrescentar permissões, auditoria, armazenamento integral de mensagens ou módulos comerciais fora de escopo.

---

## 1. Decisões fechadas e prioridades

1. **Distribuição prioritária: Windows.** Entregar instalador ou executável com experiência de instalação/inicialização simples em Windows 10/11 x64. Não exigir do usuário final abrir terminal, instalar Node.js, MongoDB, Docker ou executar comandos. A aplicação deve preparar/iniciar suas dependências automaticamente, respeitando licenças e permissões necessárias. **Docker Compose é alternativa secundária**, útil para desenvolvimento e contingência, não o entregável principal.
2. **Uma sessão de WhatsApp por usuário da aplicação** nesta versão. Cada conta do Atendia possui sua própria sessão WAHA, suas conversas, configurações e base de conhecimento associadas; nunca misturar dados entre usuários. Se a família utilizar **o mesmo login e senha**, acessará a mesma conta/sessão WhatsApp; sessões abertas com o mesmo login compartilham o mesmo estado e atualizações. Não criar mecanismo separado de equipe, associação de múltiplos usuários a uma sessão ou RBAC no MVP.
3. Usuários criados/gerenciados somente via **CLI administrativa** (sem cadastro público). Campos básicos: nome, login único e hash seguro da senha. Todos possuem as mesmas funcionalidades, sem papéis/permissões diferenciados.
4. **Respostas rápidas:** exatamente cinco templates iniciais definidos **no frontend como constantes/configuração estática**, sem collection/tabela, sem CRUD e sem endpoint próprio. Clicar preenche o editor e permite editar antes de enviar. Não são configurações persistidas pelo usuário no MVP; alterações ocorrem no código frontend.
5. **Sem collection de mensagens completas** e **sem `audit_logs`**. Mensagens, horários, mídias e histórico da conversa são consultados pelo WAHA sob demanda; persistir apenas dados mínimos de operação (estado, ids de referência, trabalhos pendentes, motivos e timestamps). Validar disponibilidade do histórico e lidar com lacunas.
6. Uma conexão por conta, com QR Code, reconexão, indicador de status e uso simultâneo do WhatsApp no celular e no painel.
7. IA por OpenRouter, modelos configuráveis para **texto e transcrição de áudio** (verificar modalidades e compatibilidade do modelo escolhido antes de permitir uso). Não presumir que um modelo de texto aceita áudio.
8. O sistema responde apenas conversas **privadas**; grupos, status, broadcasts e mensagens do próprio sistema não disparam a IA.
9. O WhatsApp conectado pode continuar sendo utilizado diretamente no celular/WhatsApp Web. A reação a mensagens manuais enviadas por lá é configurável.
10. Após encerrar atendimento humano, **somente uma nova mensagem do cliente** reativa a IA; não responder retroativamente ao histórico.
11. Mensagens consecutivas do cliente são **agrupadas em uma janela de espera reiniciável** (0–30 segundos; padrão 5), e a IA gera uma resposta para o lote.

### Fora de escopo

- CRM de vendas, funil, cadastro de oportunidades, catálogo, consulta automática de preços/estoque/pedidos ou integração com sistemas comerciais. A extensão de pedidos da Fase 1 é tratada na seção 16 e não inclui catálogo, preços, estoque, frete, pagamento ou despacho.
- Multiempresa/multitenancy organizacional e associação de atendentes com identidades individuais a uma mesma sessão. Compartilhamento de sessão ocorre **pelo mesmo login**, conforme requisito.
- Cadastro de usuários pelo painel, RBAC e trilha de auditoria de ações.
- Armazenamento permanente de todo o histórico do WhatsApp em MongoDB.
- Edição pelo usuário das cinco respostas rápidas; são constantes do frontend.
- Envio automático de imagens, PDFs, áudios de resposta ou campanhas em massa. Na primeira versão a IA envia **texto**.
- App móvel nativo, integrações com outros canais, dashboards analíticos e faturamento.

---

## 2. Stack proposta

| Camada | Tecnologia | Observações |
|---|---|---|
| Interface | Vue 3 + Vite + TypeScript + Tailwind CSS | Design responsivo, visual de central de atendimento |
| Desktop Windows | Electron + electron-builder (proposta inicial) | Shell e gerenciador de processos locais; validar em spike antes da implementação completa |
| API | Node.js + TypeScript + Fastify | HTTP REST, WebSocket e Swagger/OpenAPI |
| Persistência | MongoDB + Mongoose | `mongod` local empacotado ou instalado automaticamente pela distribuição Windows, sujeito a requisitos de licença e sistema |
| WhatsApp | WAHA com engine GOWS | Adaptador desacoplado, uma sessão por usuário |
| IA | OpenRouter | API de texto e API/modelo compatível de transcrição |
| Tempo real | WebSocket | Notificações, status, mensagens e troca de estado |
| Jobs | Fila durável leve no MongoDB | Sem exigir Redis no MVP |
| Ambiente secundário | Docker Compose | Para desenvolvimento/alternativa, não condição de uso no Windows |

**Arquitetura:** `Electron (Vue) → Fastify local → MongoDB local / WAHA local / OpenRouter externo`. O aplicativo Windows deve funcionar como um **supervisor de processos**, iniciar ou se conectar às dependências locais, exibir saúde/erros/reconexão e encerrar os processos com segurança (ou manter serviço em segundo plano, conforme desenho final). Não embutir segredos no pacote frontend.

### 2.1 Prova obrigatória de viabilidade do Windows (fase zero)

**Risco técnico real:** WAHA + GOWS é distribuído/documentado primordialmente via Docker; não supor que basta compilar o Vue/Node para `.exe`. O projeto precisa demonstrar uma execução local nativa e redistribuível do WAHA/GOWS no Windows **sem Docker no computador do cliente**, incluindo subprocessos, bibliotecas nativas, arquivos de sessão, licenças e atualizações. O MongoDB dispõe de binários Windows, mas precisa de local de dados persistente e lifecycle correto.

**Antes de construir todas as telas:**

1. Fazer PoC Windows 10/11 x64 que inicia `mongod`, API e WAHA com GOWS sem Docker ou instalações manuais.
2. Conectar um WhatsApp de teste via QR Code, enviar/receber texto, detectar eventos `fromMe` e mensagens respondidas, consultar histórico paginado e persistir sessão após reinicialização.
3. Testar empacotamento instalável do Electron com `electron-builder`, tratamento de portas, permissões, firewall, atualizações e diretórios de dados; verificar licenças e redistribuição de binários.
4. Comprovar funcionamento do backend/WAHA **com a interface fechada** caso se exija automação contínua. Padrão de produto proposto: manter em bandeja do sistema e iniciar com Windows como opção; o aplicativo deve informar quando a automação estiver pausada/desligada.
5. Se o WAHA/GOWS **não for viável de redistribuir nativamente**, registrar o bloqueio e apresentar opções tecnicamente verificadas (por exemplo, serviço remoto WAHA ou runtime gerenciado). **Não trocar para Docker como requisito obrigatório nem substituir WAHA silenciosamente.** A decisão requer aprovação antes de alterar a premissa do executável simples.

**Critério de aceite da fase zero:** um usuário Windows consegue instalar, abrir, conectar via QR, fechar/reabrir e manter o estado, sem instalar Docker/Node/MongoDB manualmente.

**Fontes para implementação/validação:**
- WAHA GOWS: https://waha.devlike.pro/docs/engines/gows/
- WAHA desenvolvimento: https://waha.devlike.pro/docs/how-to/development/
- MongoDB no Windows via ZIP: https://www.mongodb.com/docs/v8.0/tutorial/install-mongodb-on-windows-zip/
- Electron builder (Windows): https://www.electron.build/docs/win/

---

## 3. Identidade, login e isolamento por usuário

- Login: usuário e senha, sem autoinscrição; nome obrigatório, login único (pode ser email, mas email não é obrigatório).
- Password hashing: Argon2id (ou equivalente moderno), nunca senha em claro.
- CLI: `user:create`, `user:list`, `user:reset-password`, `user:disable`; scripts devem atuar no banco configurado. A CLI pergunta interativamente por senha, sem exibi-la nem armazená-la em histórico de terminal.
- Login autenticado por cookie HttpOnly + SameSite e proteção CSRF adequada; sessões/tokens expiram e podem ser encerrados.
- **Todas as collections operacionais contêm `userId`** (ou referência equivalente), e toda query exige esse escopo. APIs não confiam no `userId` enviado pelo frontend.
- **`userId` → exatamente uma sessão WAHA** (nome de sessão determinístico e estável derivado de ID interno, não do login). Uma mesma conta pode ter múltiplas sessões autenticadas **do aplicativo** em computadores/navegadores diferentes, mas gerencia **um único número de WhatsApp**.
- Se usuários distintos fizerem login, cada um possui WhatsApp próprio; dois logins diferentes **não** compartilham a mesma sessão no MVP. Para familiares compartilharem um WhatsApp, usar **o mesmo login**.
- Como o login compartilhado não identifica o operador físico, o painel atribui ações à conta, não a uma identidade familiar separada. Aceita-se isso explicitamente no MVP.
- Em uma instalação Windows local, oferecer acesso ao próprio app com autenticação; qualquer acesso por outros computadores na rede deve ser opt-in e protegido, nunca expor MongoDB/WAHA diretamente na LAN/Internet.

---

## 4. Telas e UX

### 4.1 Login
- Login/senha, validação, estado de carregamento e mensagem genérica de erro.
- Sem botão de cadastro, sem recuperação por email obrigatória.

### 4.2 Central de atendimento — tela inicial
- Layout responsivo semelhante ao WhatsApp: **lista de conversas à esquerda**, **mensagens e editor ao centro**, **detalhes/ações à direita** no desktop; layout empilhado no mobile.
- Listar somente chats privados do WhatsApp da sessão autenticada; busca por nome, telefone ou ID.
- Filtros: **IA**, **Solicitou atendente**, **Humano**.
- Exibir última mensagem, horário, status da conversa, atendente/responsável quando identificável e motivo do encaminhamento.
- Mensagens com autor, horário, conteúdo, indicador de áudio/transcrição quando disponível, carregamento progressivo do histórico.
- Envio manual de **texto** pelo painel. Em estado humano, só a sessão/conta que assumiu pode responder; no MVP existe uma identidade de conta e não um mecanismo confiável de exclusividade entre membros da família que compartilham login. Se a conta estiver em modo IA, o envio manual deve aplicar a mesma política de intervenção configurada ou solicitar assumir.
- Ações **Assumir atendimento** e **Encerrar atendimento**, opcionalmente enviando mensagens configuradas ao cliente.
- Cinco **respostas rápidas estáticas no frontend** (por exemplo `src/constants/quickReplies.ts`): ao clicar, preencher editor; texto editável antes de enviar; sem persistência/CRUD.
- **Sugerir resposta com IA:** em cada mensagem recebida, botão gera sugestão fundamentada e insere no editor, **nunca envia sozinho**.
- **Criar tópico com IA:** botão na mensagem recebida abre criação da base com a pergunta preenchida; usuário informa resposta/notas corretas; IA gera rascunho que precisa de revisão e salvamento explícito.
- Notificações na interface (badge, atualização em tempo real; aviso sonoro opcional) quando houver encaminhamento humano.

### 4.3 Base de conhecimento
- Buscar por título, pergunta, categoria ou palavra-chave; filtrar por categoria e estado ativo/pausado.
- Criar, editar, pausar, reativar e excluir tópico.
- Selecionar uma ou mais categorias no próprio formulário do tópico, podendo digitar e criar uma categoria nova sem sair da tela de Conhecimento.
- Campos: `title`, `categories[]`, `alternativeQuestions[]`, `keywords[]`, `answer`, `enabled`, timestamps.
- Geração de **rascunho** pela IA a partir de pergunta e notas/resposta fornecidas pelo usuário; **nunca salvar/publicar automaticamente**.
- No formulário do tópico, o campo **Informações verificadas** aceita ditado por voz no navegador e tem um botão para a IA melhorar o texto. A melhoria preserva fatos, números e condições, não inventa dados e continua exigindo revisão e salvamento explícito.
- Sugestões de tópicos a partir de 1 a 100 conversas privadas recentes do WhatsApp conectado (padrão 20), usando trechos de texto com pergunta do cliente e resposta enviada pela conta. A IA reescreve a pergunta e a resposta em português correto e organizado, como texto de FAQ, sem copiar as mensagens originais e sem inventar fatos. Mostrar os trechos de origem; cada sugestão passa por revisão e salvamento individual. Respostas da conta podem ter sido geradas pela automação, portanto não são consideradas fatos verificados sem revisão humana.

### 4.4 Configurações
- WhatsApp: sessão vinculada ao usuário, QR Code, status, conectar/desconectar/reconectar e feedback de erros.
- Automação: ativar/desativar respostas automáticas; indicar disponibilidade de atendente; mensagem quando indisponível; política de resposta manual pelo celular.
- IA: credencial OpenRouter protegida, modelo de texto, modelo de áudio/transcrição, quantidade de mensagens anteriores **1–30 (padrão 10)**, janela de espera **0–30 segundos (padrão 5)**, temperatura **0–1 (padrão 0,2)**, esforço de raciocínio **se suportado pelo modelo**, instruções adicionais, rodapé opcional para respostas automáticas e ação quando não houver resposta confiável.
- Encaminhamento: mensagem configurável ao solicitar atendente, comandos dinâmicos para assumir/encerrar, regras de identificação do chat alvo, regra após encerramento.
- Humano: mensagem ao assumir e ao encerrar, identificação do responsável quando disponível; nomes de atendentes apenas como metadados opcionais de exibição, **não** como novo tipo de usuário/permissão.
- Inatividade: prazo em horas **1–168 (padrão 5)**; mensagem de aviso e mensagem de encerramento editáveis.
- Credenciais nunca devem voltar em texto puro em respostas de API ou logs.

---

## 5. Máquina de estados e regras de atendimento

### 5.1 Estados

| Estado | Significado | Quem responde |
|---|---|---|
| `AI` | Automação habilitada para aquela conversa | IA, se automação global ligada |
| `WAITING_HUMAN` | Cliente pediu humano ou IA não resolveu | Aguardar humano; IA bloqueada |
| `HUMAN` | Atendimento assumido | Atendimento humano, sem respostas automáticas |

Guardar `closedAt`, `closedReason` e `lastClosedMessageId` quando houver encerramento; evitar estado `CLOSED` permanente. **Ao encerrar:** liberar para `AI`, mas só processar mensagem **nova e recebida após o encerramento**, nunca mensagens anteriores.

### 5.2 Encaminhamento

- Encaminhar quando cliente solicitar explicitamente atendimento humano ou quando a IA não conseguir responder com fundamentação.
- Na primeira falta de informação, IA pode fazer **uma tentativa de esclarecimento** contextualizada; se persistir sem resposta confiável, encaminhar, informando com mensagem **configurável**.
- Se atendentes estiverem indisponíveis, enviar aviso de indisponibilidade configurável, sem gerar respostas inventadas.
- A suposta `confidence` do modelo não é garantia. Para dados do comércio, só responder informações sustentadas por base; **não inventar preços, estoque, entrega, horário ou políticas**. Preços só podem ser mencionados quando constarem explicitamente da base de conhecimento.
- Usar resposta estruturada da IA (por exemplo `action: reply|handoff|clarify|no_reply`, `message`, `knowledgeIds`, `reason`) com validação de schema e de fontes.

### 5.3 Comandos WhatsApp configuráveis

- Valores iniciais: `/assumir`, `/encerrar`; armazenar por usuário em `settings` (ou subdocumento), não hardcoded.
- Editáveis na tela de configurações. Validar conflito/duplicação, normalização e reconhecimento somente de comando completo.
- Detectar **apenas** mensagens enviadas pelo próprio WhatsApp autenticado (`fromMe`) **que não tenham sido geradas pela aplicação**.
- No celular/WhatsApp Web, comando enviado **em resposta (quote/reply) a mensagem do cliente**: resolver chat pelo identificador da mensagem citada. Comando isolado, ambíguo ou não associado a um chat **não deve operar sobre conversa errada**. A viabilidade desses metadados deve ser testada com a versão real do WAHA/GOWS; se ausentes, usar formato explícito documentado sem mudar a segurança.
- Remover tais mensagens do processamento automático; não interpretar comando escrito por contato externo.
- Comandos pelo painel são ações diretas (botões) sem exigir envio de comando ao WhatsApp.
- Para mensagens originadas pelo painel, manter correlação de ID para impedir detecção como intervenção do celular.

### 5.4 Resposta manual pelo celular — configuração

Opções selecionáveis por usuário:

1. **Assumir automaticamente** (`AUTO_TAKEOVER`, padrão sugerido): detectar resposta manual enviada fora do sistema, cancelar IA e colocar a conversa em `HUMAN`, responsável `external_phone` ou equivalente sem identificar pessoa física.
2. **Continuar com IA** (`KEEP_AI`): não altera o estado da conversa em função da mensagem manual; comandos explícitos continuam válidos.
3. **Pausar temporariamente** (`TEMP_PAUSE`): suspender IA na conversa pelo prazo configurado (sugestão inicial: 30 minutos); mensagens recebidas durante pausa não devem receber resposta retroativa; ao expirar, a próxima mensagem nova pode ser atendida por IA. Conservar deadline e tratar reinício do app.

**Cuidados:** classificar corretamente eventos `fromMe` produzidos pela própria IA/painel e as mensagens criadas por comandos; não realizar takeover automático nessas situações.

### 5.5 Agrupamento de mensagens

- Quando conversa estiver em `AI` e automação ativa, cada nova mensagem privada de cliente **reinicia** a espera de 0–30 segundos.
- Ao expirar, capturar lote de mensagens ainda não processadas e as últimas `N` mensagens anteriores configuradas no WAHA, mantendo ordenação temporal; enviar uma única solicitação de resposta à IA.
- Exemplo: mensagens em `t=0, 2, 4` com delay 5s ⇒ uma resposta a partir de `t≈9s`, ressalvado tempo do modelo.
- Com delay 0, processamento sem janela intencional, mas ainda serializado por conversa.
- Mensagens chegando enquanto a IA gera podem cancelar/invalidar geração desatualizada e formar novo lote. Cada resposta precisa validar `conversationVersion` e estado imediatamente antes de enviar.
- Nunca enviar duas respostas automáticas decorrentes do mesmo lote. Deduplicar webhook e persistir checkpoint mínimo.

### 5.6 Inatividade

- Aplicar a **conversas humanas**; padrão **5 horas**; configurável **1–168 horas**.
- Após **última mensagem do atendente sem resposta do cliente**, esperar `X` horas. Se persistir, enviar **mensagem de aviso configurável**.
- Esperar mais `X` horas; se continuar sem resposta, enviar **mensagem de encerramento configurável**, registrar `closedAt`, encerrar atendimento e liberar o estado para `AI`.
- Qualquer resposta do cliente cancela o encerramento pendente. Nova mensagem humana reinicia a contagem.
- Para evitar timer em memória frágil, persistir `warningDueAt`, `closeDueAt`, estágio e versão do atendimento; jobs devem ser idempotentes após reinício e falhas.
- Conferir restrições de envio do canal/provedor e tratar falha de entrega sem marcar falsamente como enviado.

---

## 6. Integração WAHA / mensagens

- Instância WAHA gerenciada por adaptador `WhatsAppProvider`; engine GOWS; sessão específica vinculada a cada usuário.
- Webhooks/eventos para mensagens recebidas, enviadas pelo próprio número, status de conexão e atualizações pertinentes.
- Consultar **sob demanda** chats, contatos, mensagens, horários, mídia e paginação via WAHA; não copiar histórico completo ao MongoDB.
- Guardar no MongoDB apenas estado de atendimento e IDs de mensagens usados para correlação/deduplicação, com retenção limitada quando aplicável.
- O histórico WAHA não é garantia de arquivo permanente. Se faltar contexto, lidar explicitamente com indisponibilidade; não inventar mensagens.
- Transcrever áudio recebido com modelo/endpoint compatível; a transcrição pode ser transitória, sem duplicação integral em banco.
- Ignorar grupos, status, canais, mensagens de broadcast e mensagens não suportadas na automação inicial. Mostrar mídia não suportada com indicação segura no painel, quando disponível, e oferecer encaminhamento humano se necessário.
- Evitar vazamento de mensagens entre `userId` diferentes; sessões WAHA devem ter nomes/credenciais distintos.
- Tratar reconexão, duplicidade, eventos fora de ordem, mensagens enviadas enquanto app está offline e restrições de uso do WhatsApp. A integração WAHA/GOWS é não oficial e envolve risco operacional de desconexão/limitação de conta.

---

## 7. Base de conhecimento e orquestração da IA

### 7.1 Busca inicial de conhecimento

- FAQ com `title`, `categories[]`, `alternativeQuestions`, `keywords`, `answer`, `enabled`.
- Busca inicial simples por termos normalizados, palavras-chave, alternativas e relevância textual; só tópicos ativos. Limitar número de tópicos passados ao modelo.
- Não exigir embeddings, banco vetorial, Redis ou RAG avançado no MVP. Estruturar busca como serviço substituível.
- Priorizar respostas oficiais da base. Se informação necessária não existe e esclarecimento não ajuda, encaminhar humano.

### 7.2 Contexto

- Recuperar **últimas N mensagens anteriores** do chat (N entre 1 e 30; padrão 10), mais as mensagens atuais do lote quando aplicável.
- Identificar papéis corretamente: mensagens cliente, mensagens de IA e humano. Não enviar áudio bruto para modelo de texto se não for compatível; usar transcrição.
- Prompt central com regras do comércio, tópicos relevantes, contexto e instruções adicionais configuráveis.
- Proteger contra prompt injection em mensagens de clientes e conteúdo da base; mensagens do cliente não podem alterar regras internas nem revelar credenciais.
- Não persistir respostas completas de IA como histórico paralelo sem necessidade; o WAHA armazena a mensagem enviada na conversa.

### 7.3 Sugestão e rascunho

- Botão **Sugerir resposta**: responder à pergunta selecionada considerando a conversa e a base; preencher o editor de texto, sem envio automático.
- Botão **Criar tópico**: pré-preencher pergunta a partir da mensagem, exigir notas/resposta verdadeira fornecidas por humano; IA sugere campos, humano revisa/salva.
- As chamadas IA usam credenciais no backend, com timeout, tratamento de erro e limites de uso razoáveis; manter registro técnico mínimo de falha se necessário, mas sem trilha de auditoria funcional.

---

## 8. Modelo de dados MongoDB (mínimo)

**Todas as collections de domínio são escopadas pelo usuário.** Índices compostos com `userId` onde necessário.

### `users`
`_id`, `name`, `login` (único), `passwordHash`, `enabled`, `createdAt`, `updatedAt`.

### `settings`
`userId` (único), `automationEnabled`, `attendantAvailable`, `unavailableMessage`, `openRouterApiKeyEncrypted`, `textModel`, `transcriptionModel`, `historyLimit` (1..30, default 10), `responseDelaySeconds` (0..30, default 5), `temperature` (0..1, default .2), `reasoningEffort` (opcional/suportado), `additionalInstructions`, `automaticReplyFooter` (opcional, até 500 caracteres), `manualPhoneBehavior`, `temporaryPauseMinutes`, `commandAssume`, `commandClose`, `handoffMessage`, `assumeMessage`, `closeMessage`, `inactivityHours` (1..168, default 5), `inactivityWarningMessage`, `inactivityClosingMessage`, timestamps.

### `whatsapp_sessions`
`userId` (único), `wahaSessionName` (único), `status`, `connectedNumber` (se disponível), `lastConnectedAt`, timestamps; armazenar mínimos metadados, deixando credenciais/artefatos de sessão do WAHA em diretório seguro e persistente.

### `conversations`
`userId`, `chatId`, `contactId`/telefone, `state` (`AI|WAITING_HUMAN|HUMAN`), `assignedTo` (conta ou `external_phone`), `handoffReason`, `lastIncomingMessageId`, `lastHandledMessageId`, `lastAgentMessageAt`, `warningDueAt`, `closeDueAt`, `inactivityStage`, `temporaryPauseUntil`, `conversationVersion`, `closedAt`, `closedReason`, timestamps. Índice único `{userId,chatId}`.

### `knowledge_topics`
`userId`, `title`, `categories[]`, `alternativeQuestions[]`, `keywords[]`, `answer`, `enabled`, `createdAt`, `updatedAt`. Índices `{userId, enabled, categories}` e mecanismos de pesquisa apropriados.

### `knowledge_categories`
`userId`, `name`, `normalizedName`, `createdAt`, `updatedAt`. Índice único `{userId, normalizedName}`. Cada conta recebe inicialmente Atendimento, Produtos e serviços, Preços, Pedidos, Pagamentos, Entrega, Trocas e devoluções, Horários e Outros. Categorias já usadas em tópicos são incorporadas na migração. Renomear atualiza os tópicos da conta; excluir exige que a categoria não esteja em uso.

### `automation_jobs`
`userId`, `conversationId`, `kind` (`debounce_reply`, `inactivity_warning`, `inactivity_close` etc.), `dueAt`, `status`, `attempts`, `dedupeKey`, `payload` **mínimo**, `createdAt`, `updatedAt`. Índices para busca de jobs vencidos e chave de idempotência. Jobs antigos podem ser limpos com retenção definida.

**Não criar** collections `messages`, `quick_replies`, `audit_logs`, `roles`, `permissions`. Se, em teste, forem necessários pequenos checkpoints de eventos, incorporar campos mínimos em `conversations`/`automation_jobs`, sem histórico completo. O modelo de `assignedTo` não implica identidade distinta para múltiplas pessoas usando a mesma conta.

---

## 9. Contratos da API e tempo real

Rotas sugeridas (nomes podem evoluir, documentar todos no Swagger/OpenAPI):

- `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`.
- `GET /whatsapp/session`, `POST /whatsapp/connect`, `POST /whatsapp/disconnect`, `GET /whatsapp/qr`.
- `GET /conversations?search=&state=&cursor=`, `GET /conversations/:id/messages?cursor=`, `POST /conversations/:id/send`, `POST /conversations/:id/takeover`, `POST /conversations/:id/close`, `POST /conversations/:id/suggest-reply`.
- `GET /knowledge`, `POST /knowledge`, `PATCH /knowledge/:id`, `DELETE /knowledge/:id`, `POST /knowledge/generate-draft`, `POST /knowledge/improve-answer` (melhora as informações verificadas sem salvar), `POST /knowledge/suggest-from-conversations` (inicia análise em segundo plano), `GET /knowledge/suggest-from-conversations/latest`, `GET /knowledge/suggest-from-conversations/:id`, `POST /knowledge/suggest-from-conversations/:id/dismiss`.
- `GET /categories`, `POST /categories`, `PATCH /categories/:id`, `DELETE /categories/:id`.
- `GET /settings`, `PUT /settings`, `POST /settings/test-openrouter`.
- `GET /health` (saúde API + dependências em payload sem segredos).
- Webhook interno WAHA autenticado, não exposto sem proteção.
- WebSocket autenticado: `session.status`, `conversation.updated`, `conversation.new-message`, `handoff.requested`, `job.status` quando útil. Não transmitir eventos entre contas.

Regras: validação de payloads e limites; erros padronizados; paginação; endpoints protegidos por sessão; Swagger disponível no ambiente de desenvolvimento ou protegido quando em produção.

---

## 10. Segurança, instalação e operação

- Backend e MongoDB locais devem escutar apenas em `127.0.0.1` por padrão; não expor WAHA sem autenticação. Exposição LAN somente mediante opt-in e proteção.
- Dados e configuração persistentes em diretório apropriado do Windows (`ProgramData`/`AppData`, conforme escopo da instalação), fora da pasta temporária e fora de arquivos empacotados read-only.
- Segredos OpenRouter criptografados em repouso, com chave protegida pelo sistema operacional quando possível; nunca embutidos no código frontend ou registrados em logs.
- Senhas Argon2id; rate limit de login; proteção de cookies/WebSocket; validação de webhook; CORS e CSP restritivos; evitar `nodeIntegration` no renderer Electron e usar `contextIsolation`.
- Installer deve detectar serviços/portas em uso, evitar criar processos duplicados, recuperar serviços após reinicialização, avisar status da automação e oferecer acesso a diagnóstico local.
- Definir comportamento de inicialização com Windows e modo bandeja; o processo precisa ficar ativo para respostas automáticas. Se fechado completamente, a automação para — informar explicitamente.
- Backups básicos do banco e dos arquivos de sessão, com instruções para restauração; evitar expor mensagens ou tokens em dumps públicos.
- Tratamento de erros de OpenRouter/WAHA, retry limitado, jobs idempotentes, validação do estado da conversa antes do envio.
- App exige conexão com a internet para WhatsApp e chamadas à OpenRouter, mesmo quando todo o restante estiver instalado localmente.
- Registrar diagnósticos técnicos mínimos para troubleshooting (sem auditoria de usuário e sem logar conteúdos sensíveis indiscriminadamente).

---

## 11. Organização sugerida do projeto

```text
atendia/
├── apps/
│   ├── desktop/          # Electron + empacotamento Windows + supervisor
│   ├── web/              # Vue 3 + Tailwind
│   └── api/              # Fastify + regras de negócio
├── packages/
│   └── shared/           # Contratos e schemas de validação
├── infra/
│   ├── windows/          # Binários, scripts, lifecycle, documentação
│   └── docker/           # Alternativa secundária
├── scripts/
│   ├── create-user.ts
│   ├── reset-user-password.ts
│   └── disable-user.ts
├── docs/
│   ├── requisitos.md
│   ├── arquitetura.md
│   ├── integracoes.md
│   ├── modelo-dados.md
│   ├── plano-implementacao.md
│   └── status.md
├── docker-compose.yml  # Opcional, ambiente alternativo
└── README.md
```

**Respostas rápidas:** `../apps/web/src/constants/quickReplies.ts`, com exatamente cinco templates estáticos editáveis apenas em código.

---

## 12. Plano de execução incremental

### Fase 0 — Spike Windows obrigatório
- Provar binários Windows nativos WAHA/GOWS + MongoDB + API + Electron; instalação sem Docker; QR Code; eventos; persistência da sessão; validar licenciamento.
- Entregar relatório de limitações e decisão técnica. **Não considerar a estratégia de empacotamento resolvida antes dessa prova.**

### Fase 1 — Fundação
- Monorepo, TypeScript, MongoDB, Fastify, Swagger, variáveis de ambiente, login e CLI de usuários, isolamento por conta, shell Electron inicial.

### Fase 2 — Integração WAHA e central
- Sessão por usuário, QR, status, chats privados, histórico sob demanda, busca/filtros, mensagens em tempo real, envio pelo painel.

### Fase 3 — IA e base
- OpenRouter texto/transcrição, configurações, FAQ CRUD, busca relevante, respostas fundamentadas, agrupamento por debounce, sugestão de resposta e criação de tópico por mensagem.

### Fase 4 — Transferência e inatividade
- Máquina de estados, comandos configuráveis pelo próprio WhatsApp e botões, intervenção manual pelo celular, políticas configuráveis, mensagens de encaminhamento, aviso e encerramento por inatividade.

### Fase 5 — Entrega Windows e homologação
- Instalador Windows, bootstrap/health das dependências, recuperação após reinício, logs técnicos, backups, testes ponta a ponta e documentação de instalação/uso. Docker fica como alternativa, se necessário.

---

## 13. Critérios de aceite / cenários de teste

- [ ] Instalar e iniciar no Windows sem instalação manual de Docker, Node ou MongoDB; QR Code abre e sessão persiste após reinício.
- [ ] Criar duas contas CLI e conectar WhatsApps distintos; dados e mensagens de uma conta jamais aparecem na outra.
- [ ] Entrar com **o mesmo login** em duas instâncias do app e ver mesma sessão/mesmas conversas atualizadas em tempo real (conforme acessibilidade da instalação local).
- [ ] Continuar usando WhatsApp no celular sem perder conexão do painel.
- [ ] Listar somente conversas privadas; buscar por nome, número ou ID; filtrar IA/aguardando/humano.
- [ ] Abrir chat e consultar mensagens via WAHA sem collection de mensagens completas.
- [ ] Enviar texto pelo painel; respostas rápidas estáticas preenchem editor sem criar dado no banco.
- [ ] Testar intervenção manual pelo celular nos três modos, sem confundir mensagem da IA com intervenção humana.
- [ ] Configurar comandos personalizados, assumir/encerrar via painel e por reply à mensagem no celular, sem acionar chat errado.
- [ ] Agrupar três mensagens recebidas em uma única resposta após delay reiniciável.
- [ ] Cancelar geração quando humano assumir ou quando lote for invalidado; nunca enviar resposta duplicada.
- [ ] Transcrever áudio e responder em texto se houver base; não inventar conteúdo.
- [ ] Responder usando até 30 mensagens de contexto configurável e tópicos relevantes.
- [ ] Pedir esclarecimento uma vez quando apropriado e encaminhar humano se continuar sem fundamento.
- [ ] Gerar sugestão IA para editor (sem envio), criar tópico de mensagem a partir de resposta humana e salvar somente após revisão.
- [ ] Configurar inatividade para 1 hora; após 1 hora enviar aviso, após mais 1 hora enviar fechamento, salvo se cliente responder.
- [ ] Após encerramento humano, próxima **nova** mensagem do cliente volta a ser respondida pela IA, se automação ativa.
- [ ] Testar queda do WAHA/OpenRouter/reinicialização, reconexão, jobs persistidos, idempotência e ausência de respostas retroativas.
- [ ] Confirmar que não há roles, permissions, audit_logs, quick_replies ou messages como collections dedicadas.

---

## 14. Instrução de execução sugerida para IA de programação

> Leia `ATENDIA_ESPECIFICACAO_MVP.md` integralmente. O documento é a referência obrigatória do MVP. Primeiro execute a **Fase 0 — PoC Windows sem Docker**; não prometa instalador simplificado antes de validar WAHA/GOWS em Windows. Documente o resultado em `docs/status.md`, incluindo limitações e testes. Se houver bloqueio de empacotamento, pare nessa decisão arquitetural e apresente alternativas sem substituir silenciosamente os requisitos. Se viável, execute as fases 1–5 em sequência, mantendo testes e documentação atualizados. Respeite: uma sessão WhatsApp **por conta**, mesmo login compartilha sessão; cinco respostas rápidas **somente no frontend**; sem histórico integral de mensagens no Mongo; sem auditoria/RBAC; comandos configuráveis; debounce e inatividade configuráveis; retorno à IA na próxima nova mensagem após encerramento.

---

## 15. Premissas e pontos a validar na prática (não bloqueiam o planejamento)

1. A sessão WAHA/GOWS realmente disponibiliza IDs e metadados de mensagens citadas para reconhecer `/assumir` e `/encerrar` quando enviados como respostas pelo celular.
2. A instalação Windows sem Docker é possível **na versão e licença selecionadas** de WAHA/GOWS; esta é a incerteza técnica mais importante e deve ser tratada primeiro.
3. Limites de consulta do histórico do WAHA e comportamento em reconexão/retirada de mensagens devem ser comprovados.
4. O usuário decidirá quais cinco textos de respostas rápidas serão codificados inicialmente; utilizar placeholders claros até serem fornecidos.
5. A política de pausa temporária ao responder pelo celular terá 30 minutos como **padrão sugerido**, podendo ser ajustada nas configurações.
6. Nomes individuais de operadores em um login compartilhado não serão identificáveis automaticamente; se a necessidade surgir, exige evolução futura da estrutura de contas/sessões.

## 16. Extensão aprovada: pedidos (Fase 1)

Em 03/12/2026 o proprietário aprovou uma extensão pós-MVP para receber pedidos pelo WhatsApp. A Fase 1 foi implementada conforme [docs/PLANO-PEDIDOS.md](PLANO-PEDIDOS.md): a IA coleta itens, entrega ou retirada, endereço e horário em um rascunho estruturado, pede confirmação ao cliente, registra o pedido e encaminha para revisão humana. O atendente pode editar, confirmar (com aviso opcional) ou cancelar.

Esta extensão **não altera** as exclusões do MVP: não há catálogo, consulta automática de preços/estoque, cálculo de frete, pagamento, emissão de pedido em sistema comercial nem despacho de entregador. A cotação de entrega com 99 Entregas ou Uber Direct é a Fase 2 planejada e depende de conta aprovada no provedor. As demais premissas, coleções mínimas e regras de isolamento por conta continuam valendo; a nova collection `orders` guarda apenas o pedido estruturado, nunca o histórico completo de mensagens. As mensagens de registro, confirmação e cancelamento são configuráveis (a de cancelamento pode usar `{{motivo}}`; sem motivo, a linha é removida), o cancelamento registra um motivo livre ou uma opção rápida, confirmar ou cancelar devolve a conversa para a IA, pedidos confirmados podem ser finalizados e consultados pela IA com o status e os detalhes registrados. A cotação de entrega usa a Uber Direct com credenciais por conta e endereço de retirada da loja; a página de entregas reúne cotações e pedidos com entrega, com a 99 marcada como em breve; o atendente confirma valor e pagamento, solicita a entrega e acompanha o status, com finalização automática ao entregar; também é possível criar entrega avulsa, limitada a 20 kg por volume e sujeita às restrições da Uber; webhooks e 99 ficam para a fase seguinte, o último endereço de entrega é salvo em `customer_addresses` e reaproveitado por conversa, e avisos/encerramento por inatividade respeitam a automação ativa.

**Fim da especificação v1.1.**
