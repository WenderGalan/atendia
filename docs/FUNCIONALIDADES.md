# Funcionalidades do AtendIA

O AtendIA reúne o atendimento do WhatsApp, a automação com IA, pedidos, entregas e indicadores em um painel único, multiusuário e responsivo. Este documento descreve o que cada parte faz. Para instalar e rodar o projeto, veja o [README](../README.md); para o que já foi homologado, veja o [status da implementação](STATUS-IMPLEMENTACAO.md).

## Telas do painel

### Início

Painel operacional, pensado para responder “o que precisa de atenção agora?”:

- conversas aguardando atendente, pedidos para confirmar e entregas em andamento com atalho para cada área;
- filas de pedidos para revisão, próximos pedidos e entregas pendentes;
- acessos rápidos para Conversas, Pedidos, Entregas, Conhecimento, Resultados e Configurações.

As seções de pedidos e entregas aparecem apenas quando as funcionalidades estão habilitadas na conta.

### Resultados

Indicadores de atendimento (atividade, IA e humano), pedidos (recebidos, concluídos, cancelados, aguardando confirmação e confirmados), entregas (concluídas, canceladas e em andamento) e base de conhecimento. O período começa em **7 dias** e pode ser trocado para Hoje, 30 dias ou Tudo, com gráficos por dia ou por mês e tabelas acessíveis para leitores de tela.

### Conversas

- Lista privada do WhatsApp com busca, foto do contato e filtros Todas, IA, Solicitou e Humano.
- Histórico carregado sob demanda direto do WAHA, sem cópia integral no banco.
- Envio manual de mensagens, aviso do pedido em andamento e ações de **Assumir** e **Encerrar**.
- Atualização em tempo real por WebSocket e estado do atendimento (IA, aguardando atendente ou humano).

### Pedidos

- A IA coleta itens, entrega ou retirada, endereço e horário, apresenta um resumo e só registra o pedido depois da confirmação do cliente.
- O pedido chega à fila aguardando revisão; o atendente pode editar, confirmar (com aviso opcional ao cliente), cancelar ou finalizar.
- Busca por número, cliente, telefone, item ou endereço, filtros por estado e cards com pagamento, cotação e entrega.
- Valor, pagamento confirmado e total do pedido; depois do pagamento, o atendente solicita a entrega.
- A IA consulta o pedido mais recente da conversa e informa o andamento (aguardando confirmação, confirmado, finalizado ou cancelado) com os detalhes registrados.

### Entregas

- Cotações e entregas de pedidos com **Uber Direct**, além de **entregas avulsas** sem pedido.
- Busca, filtro por status e cards com progresso, entregador, endereço, telefone e código copiáveis.
- Endereço com busca e sugestões (OpenStreetMap/Nominatim), preenchendo rua, número, bairro, cidade, UF e CEP.
- Acompanhamento por polling e webhook assinado, com finalização automática do pedido quando a Uber marca a entrega como concluída.
- Cancelamento e exclusão do histórico finalizado.

### Conhecimento

- Tópicos com título, perguntas alternativas, palavras-chave, resposta e categorias.
- Categorias múltiplas por tópico, com criação direta no seletor e nove categorias iniciais por conta.
- **Criar rascunho com IA** a partir da pergunta do cliente e das informações verificadas.
- **Sugerir pelas conversas**: análise de um período (7, 30, 90 dias, personalizado ou tudo), em segundo plano, com revisão individual antes de salvar.

### Configurações

Seções na própria árvore de navegação:

- **Conexão**: sessão do WhatsApp por QR Code ou código no celular, com status e desconexão.
- **Automação**: respostas automáticas, regras de envio manual e rodapé opcional.
- **Pedidos**: captura de pedidos, modalidades aceitas e mensagens de registro, confirmação e cancelamento.
- **Entrega**: credenciais da Uber Direct, endereço da loja, webhook e avisos de entrega.
- **Inteligência artificial**: modelo de texto, histórico e temperatura, com validação dos modelos configurados.
- **Atendimento humano**: disponibilidade e agenda semanal do atendente.
- **Aparência**: tema claro, escuro ou automático.

### Minha conta

Edição de nome, usuário e foto do perfil, além da troca de senha — que encerra as outras sessões abertas e mantém apenas o dispositivo atual.

## Atendimento e automação

- O atendimento alterna entre **IA**, **aguardando atendente** e **humano**. A automação começa desligada em cada conta e pode ser ativada em Configurações.
- A IA encaminha para uma pessoa quando falta informação confiável ou quando o cliente pede. Cada encaminhamento gera notificação persistida e push.
- É possível assumir ou encerrar pelo painel ou por comandos enviados no WhatsApp em resposta a uma mensagem do cliente, com até dez comandos por ação (um por linha).
- A presença “digitando” começa ao enfileirar o atendimento e para ao responder, cancelar ou encaminhar.
- Avisos e encerramento por inatividade só são enviados com as respostas automáticas ativas.
- A agenda do atendente aceita até quatro intervalos por dia e virada da meia-noite, preenchida manualmente ou sugerida pela IA para revisão. Fora da agenda, novas conversas na automação recebem a mensagem de indisponibilidade.
- Áudios são transcritos quando há modelo compatível; imagens JPG, PNG, WebP e GIF são descritas pelo modelo visual antes da resposta.
- O rodapé automático é opcional, pode ser sugerido pela IA e não altera mensagens enviadas manualmente.

## IA e base de conhecimento

- As respostas usam somente os tópicos cadastrados na base, para reduzir respostas inventadas.
- Toda chamada ao OpenRouter passa por [`apps/api/src/ai/client.ts`](../apps/api/src/ai/client.ts), que concentra endpoint, timeouts, limites de saída, formatos de resposta e o catálogo `AI_TASKS`.
- Os prompts ficam em [`apps/api/src/ai/prompts.ts`](../apps/api/src/ai/prompts.ts). Os limites de contexto (`PROMPT_LIMITS`) controlam histórico, pergunta atual e quantidade de tópicos para manter o custo previsível.
- Chave e modelos ficam apenas no `.env`; o painel não expõe credenciais.
- Cada chamada registra no log da API a tarefa, o modelo, os tokens, o custo e a duração — nunca o conteúdo das mensagens.
- O OpenRouter é um serviço externo e pode gerar custos conforme o uso.

### Sugestões a partir das conversas

A análise varre as conversas privadas com atividade no período escolhido (até 1.000 por execução, com aviso de truncamento), faz duas etapas de IA — extração de candidatos e consolidação — e enfileira o resultado para revisão. Execuções e até três trechos de evidência por tópico ficam disponíveis por 30 dias. Nenhum tópico é salvo sem confirmação.

## Pedidos em detalhe

- O rascunho guarda itens, entrega ou retirada, endereço e horário; o pedido nasce como **aguardando revisão** e gera notificação.
- Endereço, bairro, CEP, complemento e referência são opcionais no pedido base.
- Com a cotação Uber configurada, a IA pede CEP e bairro uma única vez, assume a UF da loja (MS por padrão) e, se o cliente não souber, a equipe completa antes de cotar.
- Quando o cliente não informa a cidade, a cidade da loja é assumida sem perguntar de novo; outra cidade é tratada como fora da área de entrega.
- O último endereço de entrega é reaproveitado no próximo pedido.
- Mensagens de registro, confirmação e cancelamento são configuráveis. No cancelamento, o atendente pode escolher um motivo rápido ou digitar outro, incluído na mensagem com `{{motivo}}`.
- Confirmar ou cancelar devolve a conversa para a IA. Pedidos confirmados podem ser finalizados; confirmados, finalizados ou cancelados podem ser excluídos, mas os que aguardam revisão não.
- As notificações usam o nome do contato quando o WhatsApp o informa; sem nome, mostram o número.

## Entregas em detalhe

- A cotação retorna valor, ETA e validade e exige o endereço da loja com CEP.
- O atendente define o valor do pedido, confirma o pagamento e solicita a entrega; o status é acompanhado até a conclusão.
- A entrega avulsa não depende de pedido: aceita até 20 kg por volume, exige descrição e pagamento confirmado e recusa itens proibidos.
- As notificações de entrega podem ser ligadas ou desligadas por evento e por canal: **Notificar equipe (app)** e **Avisar cliente (WhatsApp)**.
- Para homologação com credenciais de teste, a configuração oferece o modo **Robo Courier**, que faz a Uber simular o entregador.

## Notificações e PWA

- A central de notificações fica no drawer lateral e reúne encaminhamentos, pedidos, entregas, sugestões de conhecimento e avisos de teste.
- O clique em uma notificação push abre a central e, quando aplicável, a conversa pelo deep link `?chat=<chatId>`.
- O painel instala como PWA (manifesto, ícones 192/512 e service worker). O cache cobre apenas a interface; `/api` e `/ws` nunca são armazenados.
- Push exige HTTPS (ou localhost) e, no iPhone, iOS 16.4 ou superior com o app aberto pela Tela de Início.
- O par de chaves VAPID é configurado no `.env`; trocá-lo invalida as inscrições existentes e exige reativar as notificações em cada dispositivo.

## Modo demonstração

Com `VITE_DEMO=true`, o painel usa um mock local em [`apps/web/src/demo`](../apps/web/src/demo) e roda sem API, MongoDB, WAHA ou OpenRouter. O login aceita qualquer usuário e senha, tudo fica em memória e volta ao início ao recarregar, e o WebSocket é ignorado (as conversas se atualizam por requisições REST). Esse modo é usado na vitrine pública e nunca entra no build de produção.

## Limites e cuidados

- A integração WAHA/GOWS com o WhatsApp é não oficial e pode sofrer desconexões ou limitações da plataforma.
- O MongoDB guarda contas, configurações, estado das conversas, pedidos e metadados — não o histórico completo de mensagens.
- O acesso por HTTP transmite login e conversas sem criptografia; use HTTPS em qualquer ambiente com clientes reais.
- Segredos (`COOKIE_SECRET`, `WAHA_API_KEY`, `VAPID_PRIVATE_KEY`, `OPENROUTER_API_KEY`) nunca devem ir para o frontend, o banco ou o Git.
