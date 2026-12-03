# Status de implementação do Atendia

Atualizado em 18/11/2026. Fonte de verdade: `ATENDIA_ESPECIFICACAO_MVP.md` v1.1, com os ajustes solicitados depois para identidade visual, acesso mobile/PWA, OpenRouter no `.env`, comandos múltiplos e conexão WhatsApp. A Fase 0 e o empacotamento Windows seguem adiados por instrução do usuário.

## Fases

| Fase | Estado | Entrega atual |
|---|---|---|
| 1 — Fundação | Implementada e validada para desenvolvimento | Monorepo npm, Vue 3/Vite/TypeScript/Tailwind, Fastify/TypeScript, MongoDB/Mongoose, login por cookie, CLI administrativa, configurações persistidas e Swagger/OpenAPI. |
| 2 — WAHA e central | Implementada; homologação com número real pendente | WAHA/GOWS, sessão por conta, QR automático e renovado, status, chats privados, mensagens sob demanda, envio e WebSocket autenticado. QR e engine GOWS validados no serviço local real. |
| 3 — IA e base | Implementada; áudio WhatsApp real pendente | OpenRouter texto/transcrição via `.env`, validação de modelos, CRUD de tópicos, fontes para respostas, debounce durável, sugestão e rascunho. Modelos, resposta JSON e transcrição de áudio sintético validados no serviço real. Credencial existente migrada do MongoDB para o `.env` local e campos legados removidos após verificação. |
| 4 — Humano e inatividade | Implementada; eventos reais pendentes | Estados AI/WAITING_HUMAN/HUMAN, ações no painel, múltiplos comandos por ação com reply verificado, políticas de resposta manual e jobs duráveis de aviso/encerramento. |
| 5 — Estabilização | Parcial | Testes de regras, smoke HTTP/Mongo/WAHA, typecheck, build e revisão visual mobile. Faltam testes ponta a ponta com WhatsApp real, OpenRouter e falhas/reinícios prolongados. Instalador Windows fora da execução atual. |

## Funcionalidades e decisões

- Interface com logo fornecida, tipografia Manrope/DM Sans, favicon e ícones PWA fornecidos. Layout responsivo com menu hambúrguer e ações do atendimento em painel lateral no celular.
- Menu desktop com fundo azul escuro e contraste restaurados; login com logo centralizada, campos com ícones e botão acessível para mostrar/ocultar a senha. Botões de ação receberam ícones e estados de foco/hover.
- Lista e cabeçalho de conversas exibem a foto entregue pelo `chats/overview` do WAHA. Na ausência da foto ou em erro de carregamento, mostram iniciais do contato ou ícone de pessoa. A listagem não faz chamadas adicionais ao WAHA para buscar fotos.
- A conversa abre na mensagem mais recente; ao carregar mensagens antigas, a posição de leitura é preservada. O cabeçalho mostra estado descritivo e ação de assumir/encerrar, com texto no desktop e somente ícone com dica e rótulo acessível no mobile. A coluna lateral redundante foi removida e o menu usa “Conhecimento”.
- A tela Conhecimento usa um seletor de categorias com criação inline: é possível marcar as categorias existentes, digitar uma nova e criá-la com Enter, e escolher mais de uma categoria por tópico (até 8). O formulário usa largura total no lugar da lista e foco automático no título ao criar/editar. No mobile, o foco rola até o campo e as ações ficam à direita. “Criar rascunho com IA” fica no cabeçalho e abre uma modal; após gerar, os campos da modal são limpos e o tópico permanece pendente de revisão e salvamento explícito. Os dois campos da modal são opcionais: dá para gerar só com a pergunta, só com as informações verificadas ou com ambos; sem notas, a resposta fica vazia para preenchimento manual. O campo de pergunta do cliente fica em primeiro e recebe o foco; as próprias notas preenchem a resposta caso o modelo devolva esse campo vazio.
- Não existe mais uma tela separada de Categorias. As nove categorias iniciais e os nomes já usados em tópicos são cadastrados no MongoDB uma única vez por conta; a API mantém as rotas de categorias para consulta e criação usadas pelo seletor do Conhecimento e para renomeação compatível com os tópicos.
- “Sugerir pelas conversas” analisa de 1 a 100 chats privados recentes do WAHA conforme a quantidade escolhida (padrão 20), até 20 mensagens de texto por chat, e mostra sugestões com os trechos de pergunta e resposta usados. Cada sugestão pode ser removida da lista antes da revisão, sem persistir nada. A pessoa abre cada sugestão no formulário, revisa e salva individualmente. Nenhuma sugestão é persistida pela análise; textos da conversa são enviados à OpenRouter somente ao acionar a análise.
- A tela Configurações é organizada em abas com ícones: Conexão, Automação, Inteligência artificial, Atendimento humano e Aparência. O botão Salvar configurações aparece nas abas que alteram configurações persistidas; Conexão e Aparência têm ações próprias.
- A tela **Minha conta** fica no menu lateral, logo abaixo de Configurações, e também abre ao clicar no cartão do usuário. Ela reúne em uma única tela os dados do perfil (nome, usuário de acesso e foto, reduzida para 256 px no navegador) e a segurança (troca de senha com a senha atual, mantendo apenas a sessão do dispositivo que fez a alteração). O usuário de acesso continua único por conta.
- O rodapé opcional das mensagens automáticas é configurado na tela Configurações. O botão “Melhorar com IA” usa o texto atual e as Instruções adicionais para sugerir um rodapé curto, que ainda precisa ser revisado e salvo. O rodapé é acrescentado às respostas da IA, aos avisos automáticos de encaminhamento e inatividade e à simulação correspondente; não altera mensagens enviadas manualmente. O botão Salvar configurações fica alinhado à direita.
- A disponibilidade do atendente aceita uma agenda semanal opcional, com até quatro intervalos por dia e períodos noturnos. O fuso vem de `BUSINESS_TIME_ZONE`. Quando a agenda está ativa, novas mensagens na automação recebidas fora dela são encaminhadas com a mensagem de indisponibilidade; a simulação usa a mesma regra. A IA pode sugerir a agenda a partir de uma descrição, mas a pessoa precisa revisar e salvar.
- A seção aberta no menu é registrada no fragmento da URL e restaurada após recarregar a página; voltar e avançar no navegador também atualizam a seção. Ao iniciar o PWA instalado com sessão ativa, a abertura volta para Conversas.
- Assumir uma conversa exibida pelo WAHA agora cria seu registro de estado caso ela ainda não tenha chegado por webhook. Uma falha no envio do aviso de assumir/encerrar não desfaz a mudança de estado nem gera erro interno; a API retorna `noticeSent: false` e o painel informa que o aviso não foi confirmado. Envios incertos não são repetidos automaticamente.
- PWA com manifesto, ícones 192/512, service worker e build servido pela API em produção. Cache cobre somente a interface e arquivos estáticos; `/api` e `/ws` não são armazenados. Instalação em outro dispositivo requer HTTPS; `localhost` é exceção apenas para teste local.
- Uma sessão WAHA por `userId`. QR é solicitado ao entrar em `SCAN_QR_CODE`, consultado novamente quando necessário e atualizado a cada 15 segundos enquanto a tela de configurações está aberta. Falhas e estados de espera aparecem em linguagem de usuário.
- OpenRouter usa `OPENROUTER_API_KEY`, `OPENROUTER_TEXT_MODEL` e `OPENROUTER_TRANSCRIPTION_MODEL` no `.env`. A API retorna apenas indicadores de disponibilidade; não expõe chave nem modelos. O único registro legado foi comparado com o `.env` e limpo do MongoDB após smoke da API compilada.
- Comandos de assumir e encerrar aceitam uma linha por comando, são normalizados e não podem duplicar ou conflitar entre ações. O comando exige reply para mensagem do mesmo chat.
- Registros antigos com comandos salvos como texto são convertidos para listas ao iniciar a API. A resposta de configurações e o frontend também normalizam formatos legados antes de renderizar os campos.
- Requests GET do WAHA aguardam e tentam novamente em 429; a interface espaça buscas, consultas de sessão e QR. O limite global da API foi ampliado para 300/minuto, mantendo login em 5/minuto. Envios POST não são repetidos automaticamente para evitar duplicação.
- Collections: `users`, `settings`, `whatsapp_sessions`, `conversations`, `knowledge_categories`, `knowledge_topics`, `automation_jobs`. Mensagens completas permanecem no WAHA; MongoDB guarda somente metadados e IDs necessários para estado, fila e deduplicação.
- Senhas usam Argon2id. Cookies são HttpOnly, SameSite Strict e Secure quando a origem é HTTPS; logout revoga a sessão. Requisições mutáveis exigem a origem configurada.
- A CLI de criação e redefinição aceita senhas de 6 caracteres ou mais; o requisito aparece no prompt oculto da CLI e junto ao campo de senha no login.
- Cinco respostas rápidas são constantes do frontend e preenchem o editor para revisão. Swagger/OpenAPI documenta rotas e resumos em `/docs` no desenvolvimento; schemas detalhados de todos os corpos/respostas ainda não estão completos.
- Docker Compose é usado somente para MongoDB e WAHA no desenvolvimento. Portas desses serviços são publicadas em loopback.

## Testes executados em 18/11/2026

- `npm run typecheck`: passou para API e web.
- `npm test`: 5 testes passaram, incluindo bloqueio da IA em estado humano/versão obsoleta, corte após encerramento, comandos múltiplos com reply e fontes válidas.
- `npm run build`: API e web compilaram.
- Smoke HTTP/Mongo na API compilada: login 200, isolamento entre contas, comandos múltiplos normalizados, conflito 400, OpenRouter apenas no ambiente, logout revogado, webhook duplicado processado uma vez, takeover serializado e saúde API/Mongo/WAHA OK. Dados temporários removidos.
- Smoke WAHA/GOWS: criação de sessão 200, status STARTING, QR `image/png` 200, engine GOWS e webhook autenticado confirmados; sessão temporária removida.
- Build de produção em mesma origem: `/`, `/manifest.webmanifest` e `/pwa-192.png` responderam 200 com tipos corretos.
- Revisão em navegador de 390 × 844: login, central vazia, menu lateral, configurações e QR Code real. Sem rolagem horizontal; service worker ativo e manifesto com ícones 192/512. Conta e sessão temporárias removidas.
- Revisão visual posterior em desktop e mobile: menu com fundo `#081d45`, logo centralizada, campos de login alinhados, botão de senha alternando `password`/`text` com rótulo acessível, filtros com ícones sem quebra de linha em 390 px. Conta temporária removida.
- Revisão visual da listagem com foto local de teste e avatar de iniciais em 390 px; sem rolagem horizontal. Os elementos temporários foram removidos do navegador e a conta de teste foi apagada. Foto real de contato WAHA ainda depende da homologação com número conectado.
- Correção de 18/11: `commandAssume.join is not a function` foi reproduzido como incompatibilidade de formato entre um registro legado do MongoDB e a API antiga ainda ativa. A API foi reiniciada na porta 8787; o registro existente agora contém duas listas. `npm run typecheck`, `npm test` (6 testes) e `npm run build` passaram. Smoke HTTP/Mongo/WAHA passou e a tela de configurações abriu no navegador com ambos os comandos visíveis, sem erro. Conta temporária removida.
- Revisão da conversa em navegador: fixture temporária com 30 mensagens abriu com distância 0 do fim da rolagem; ao carregar 30 mensagens antigas, a posição relativa permaneceu idêntica (`positionDelta=0`). Cabeçalho e ação foram conferidos em desktop e 390 px mobile; no mobile o rótulo do botão fica oculto e o `aria-label` permanece. A fixture existiu apenas no navegador de teste. Typecheck, 6 testes e build passaram novamente.
- Migração da configuração OpenRouter: um registro com chave criptografada e modelos foi transferido para `.env` (permissão 600), validado pela API e removido do banco; nenhum campo legado permaneceu.
- OpenRouter real: catálogo confirmou os modelos de texto e transcrição; chamada de texto retornou JSON válido com limite de saída adequado; áudio WAV sintético curto foi transcrito e reconheceu “Atendia”. Uma primeira tentativa com 32 tokens terminou truncada, por isso o teste foi repetido com 256 tokens. Nenhuma mensagem de cliente foi enviada nesses testes.
- Ajustes desta rodada: `npm run typecheck`, `npm test` (6/6) e `npm run build` passaram. Smoke HTTP/Mongo/WAHA na API compilada passou com a porta temporária 8788: takeover de conversa sem registro, isolamento entre contas e assumir/encerrar com falha simulada de envio do aviso (estado preservado e `noticeSent: false`). Os dados temporários foram removidos.
- Revisão mobile em navegador a 390 × 844: título “Conhecimento”, categorias e modal acessíveis, foco automático no título, campo visível após a rolagem, ações alinhadas à direita e largura do documento igual à viewport (sem rolagem horizontal). A conta temporária foi removida. A API local na porta 8787 foi reiniciada com a correção.

## Problemas e limites confirmados

1. Não houve conexão de número WhatsApp real. Envio/recebimento, `fromMe`, quote/reply do GOWS, histórico após reconexão, áudio e uso simultâneo no celular precisam de homologação. Comando sem quote verificável é ignorado por segurança.
2. Texto e transcrição sintética passaram no OpenRouter real, mas o fluxo ponta a ponta com áudio recebido pelo GOWS e formato real ainda não foi testado. A automação permanece desligada por padrão.
3. A fila evita reenvio após resultado incerto, mas um envio aceito pelo WAHA sem confirmação pode exigir revisão humana. Falhas simultâneas reais ainda precisam de ensaio.
4. Busca de conversas usa paginação do WAHA; a busca na interface filtra a página carregada.
5. O histórico WAHA pode ter lacunas. O job falha sem inventar mensagens quando IDs pendentes não são encontrados.
6. O PWA precisa de conexão para dados e de HTTPS para instalação no celular. O QR do WhatsApp precisa ser lido a partir de outra tela se o AtendIA estiver aberto no mesmo celular.
7. Não há instalador/supervisor Windows, backup automático ou homologação após reinício. Esses itens dependem da Fase 0 adiada.

## Próximos passos

1. Conectar um WhatsApp de teste e percorrer os cenários de aceite: webhook, comando por reply, políticas manuais, áudio, debounce, inatividade e reconexão.
2. Validar o fluxo completo de IA com mensagens e áudios recebidos de um número WhatsApp de teste.
3. Completar schemas OpenAPI e testes de integração da fila com eventos fora de ordem e falhas; corrigir qualquer divergência observada.
4. Executar a PoC Windows sem Docker quando o adiamento da Fase 0 for encerrado.
