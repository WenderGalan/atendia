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
- As ações **Criar tópico** e **Sugerir resposta** descrevem imagens e transcrevem áudios com a IA. O conteúdo é reaproveitado no cache da conversa e fica disponível para revisão antes de gerar o rascunho.
- Atualização em tempo real por WebSocket e estado do atendimento (IA, aguardando atendente ou humano).

### Pedidos

- A IA coleta itens, entrega ou retirada, endereço e horário, apresenta um resumo e só registra o pedido depois da confirmação do cliente.
- O pedido chega à fila aguardando revisão; o atendente pode editar, confirmar (com aviso opcional ao cliente), cancelar ou finalizar.
- Na confirmação, o atendente pode isentar a entrega: o cliente passa a pagar somente o valor do pedido. Na mensagem de confirmação, a variável `{{entrega}}` exibe o valor ou apenas “gratuito” quando a entrega é isenta.
- Com o Mercado Pago configurado, também pode marcar **Cobrar o cliente pelo Mercado Pago**: o Checkout Pro gera um link pelo total e a variável `{{link_pagamento}}` leva o link na confirmação. A cobrança e o aviso são preparados antes de confirmar; falhas do provedor não confirmam o pedido.
- Pedidos de simulação também podem gerar um link real do Checkout Pro, por exemplo com credenciais de teste. Como nada é enviado ao WhatsApp nesse modo, a confirmação com o link e o aviso de pagamento aprovado aparecem na própria conversa de simulação.
- Em **Configurações → Pedidos**, cada mensagem pode ter seu envio automático controlado. O aviso ao registrar vem ligado e os avisos ao confirmar e ao cancelar vêm marcados por padrão, podendo ser alterados em cada pedido. A confirmação automática de pagamento também vem ligada.
- Busca por número, cliente, telefone, item ou endereço, filtros por estado e cards com pagamento, cotação e entrega.
- Valor, pagamento confirmado e total do pedido; depois do pagamento, o atendente solicita a entrega.
- A IA consulta o pedido mais recente da conversa e informa o andamento (aguardando confirmação, confirmado, finalizado ou cancelado) com os detalhes registrados.

### Entregas

- Cotações e entregas de pedidos com **Uber Direct**, além de **entregas avulsas** sem pedido.
- Busca, filtro por status e cards com progresso, entregador, endereço, telefone e código copiáveis.
- Endereço com busca e sugestões (OpenStreetMap/Nominatim), preenchendo rua, número, bairro, cidade, UF e CEP.
- Acompanhamento por polling e webhook assinado, com finalização automática do pedido quando a Uber marca a entrega como concluída.
- Cancelamento e exclusão do histórico finalizado.

### Pagamentos

- Lista as cobranças dos pedidos, com busca, filtro por situação e detalhes de tentativas, links e confirmações manuais.
- Mostra link aguardando pagamento, processamento, pago, pago manualmente, revisão, estorno e contestação. O pagamento só é reconhecido depois de consultado no Mercado Pago; o webhook apenas aciona a atualização.
- Confirma o pagamento pelo webhook assinado, reconcilia cobranças abertas e avisa a equipe com atalho para a cobrança.
- Permite copiar ou reenviar o link, reenviar a confirmação de pagamento, gerar outro link depois da validade e, com motivo e confirmação explícita, realizar ou desfazer uma confirmação manual auditada.
- O valor confirmado libera a retirada e a solicitação de entrega. Pendência, revisão, estorno ou contestação bloqueiam novas etapas; uma entrega já iniciada não é desfeita.
- A validade dos links é configurável. Ao expirar, o pedido ainda confirmado pode receber outro link somente depois de uma nova consulta ao provedor e sem pagamento em andamento.
- Cobranças ainda não pagas podem ser excluídas pelo menu de ações, com confirmação. Em ambiente de teste, pagamentos já aprovados também podem ser excluídos. Antes da exclusão, a aplicação consulta o Mercado Pago e tenta encerrar o link aberto. Cobranças em processamento, em revisão, estornadas ou contestadas permanecem no histórico, e pagamentos aprovados em produção não podem ser excluídos.

### Conhecimento

- Tópicos com título, perguntas alternativas, palavras-chave, resposta e categorias.
- Categorias múltiplas por tópico, com criação direta no seletor e nove categorias iniciais por conta.
- **Criar rascunho com IA** a partir da pergunta do cliente e das informações verificadas.
- O rascunho também pode partir de uma imagem ou áudio enviados na conversa, usando a descrição ou transcrição gerada pela IA como pergunta do cliente.
- **Sugerir pelas conversas**: análise de um período (7, 30, 90 dias, personalizado ou tudo), em segundo plano, com revisão individual antes de salvar.

### Configurações

Seções na própria árvore de navegação:

- **Conexão**: sessão do WhatsApp por QR Code ou código no celular, com status e desconexão.
- **Automação**: respostas automáticas, regras de envio manual e rodapé opcional.
- **Pedidos**: captura de pedidos, modalidades aceitas e mensagens de registro, confirmação, cancelamento e pagamento confirmado, incluindo o envio automático dessa última ao cliente.
- **Entrega**: credenciais da Uber Direct, endereço da loja e webhook.
- **Pagamento**: credenciais validadas do Mercado Pago, URL de webhook, validade dos links e envio de cobranças. Desligar impede novas cobranças, mas não invalida links já emitidos.
- **Inteligência artificial**: modelo de texto, histórico e temperatura, com validação dos modelos configurados.
- **Atendimento humano**: disponibilidade e agenda semanal do atendente.
- **Notificações**: liga/desliga por tipo de aviso da equipe — encaminhamento para atendente, espera longa, novo pedido aguardando confirmação, pedido programado avisado minutos antes, análise de conversas concluída ou com falha, pagamentos — e, na entrega, canais e mensagens por evento.
- **Aparência**: tema claro, escuro ou automático.

Os campos de mensagem com variáveis têm o botão **Simular**, que exibe a mensagem com valores de exemplo (entregador, veículo, placa, resumo, total etc.) e bloqueia a edição enquanto a pré-visualização está aberta.

### Minha conta

Edição de nome, usuário e foto do perfil, além da troca de senha — que encerra as outras sessões abertas e mantém apenas o dispositivo atual.

## Atendimento e automação

- O atendimento alterna entre **IA**, **aguardando atendente** e **humano**. A automação começa desligada em cada conta e pode ser ativada em Configurações.
- A IA encaminha para uma pessoa quando falta informação confiável ou quando o cliente pede. Cada encaminhamento gera notificação persistida e push, que pode ser desligada em **Configurações → Notificações**.
- É possível assumir ou encerrar pelo painel ou por comandos enviados no WhatsApp em resposta a uma mensagem do cliente, com até dez comandos por ação (um por linha).
- A presença “digitando” começa ao enfileirar o atendimento e para ao responder, cancelar ou encaminhar.
- Avisos e encerramento por inatividade só são enviados com as respostas automáticas ativas.
- Quando a espera por um atendente ou por resposta da equipe passa do tempo configurado, a equipe recebe uma notificação por espera. Uma resposta humana encerra a espera; novas mensagens do cliente não reiniciam a contagem. O aviso independe das respostas automáticas estarem ativas.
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

A conclusão e a falha da análise avisam a equipe na central e no push; os dois avisos podem ser desligados separadamente em **Configurações → Notificações**.

## Pedidos em detalhe

- O rascunho guarda itens, entrega ou retirada, endereço e horário; o pedido nasce como **aguardando revisão** e gera notificação para a equipe, que pode ser desligada em **Configurações → Notificações**.
- Pedidos com dia e horário marcados avisam a equipe minutos antes do horário (padrão de 60 minutos, configurável), uma vez por horário programado. O aviso vale para pedidos aguardando confirmação ou confirmados; cancelados, concluídos e de simulação não avisam.
- Endereço, bairro, CEP, complemento e referência são opcionais no pedido base.
- Com a cotação Uber configurada, a IA pede CEP e bairro uma única vez, assume a UF da loja (MS por padrão) e, se o cliente não souber, a equipe completa antes de cotar.
- Quando o cliente não informa a cidade, a cidade da loja é assumida sem perguntar de novo; outra cidade é tratada como fora da área de entrega.
- O último endereço de entrega é reaproveitado no próximo pedido.
- Mensagens de registro, confirmação e cancelamento são configuráveis. No cancelamento, o atendente pode escolher um motivo rápido ou digitar outro, incluído na mensagem com `{{motivo}}`.
- Na confirmação, a isenção da entrega zera a cobrança do frete no total; a variável `{{entrega}}` passa a exibir “gratuito” no lugar do valor.
- Confirmar ou cancelar devolve a conversa para a IA. Pedidos confirmados podem ser finalizados; confirmados, finalizados ou cancelados podem ser excluídos, mas os que aguardam revisão não.
- Na conversa de simulação, confirmar ou cancelar o pedido de teste exibe no chat o aviso configurado que o cliente receberia, sem enviar nada ao WhatsApp; a simulação também volta para a IA quando estava aguardando atendente.
- As notificações usam o nome do contato quando o WhatsApp o informa; sem nome, mostram o número.

## Entregas em detalhe

- A cotação retorna valor, ETA e validade e exige o endereço da loja com CEP.
- O atendente define o valor do pedido, confirma o pagamento e solicita a entrega; o status é acompanhado até a conclusão.
- A entrega avulsa não depende de pedido: aceita até 20 kg por volume, exige descrição e pagamento confirmado e recusa itens proibidos.
- Em **Configurações → Notificações**, os avisos de entrega podem ser ligados ou desligados por evento e por canal: **Notificar equipe (app)** e **Avisar cliente (WhatsApp)**.
- Para homologação com credenciais de teste, a configuração oferece o modo **Robo Courier**, que faz a Uber simular o entregador.

## Notificações e PWA

- A central de notificações fica no drawer lateral e reúne encaminhamentos, esperas longas, pedidos, entregas, sugestões de conhecimento e avisos de teste.
- O clique em uma notificação push ou na central abre o destino dela: a conversa pelo deep link `?chat=<chatId>`, Pedidos, Entregas, a execução do Conhecimento por `?knowledge=<runId>` ou a inbox para avisos de teste. Com o app aberto, a tela é atualizada sem recarregar; sem janela aberta, a URL de destino é carregada.
- O painel instala como PWA (manifesto, ícones 192/512 e service worker). O cache cobre apenas a interface; `/api` e `/ws` nunca são armazenados.
- Push exige HTTPS (ou localhost) e, no iPhone, iOS 16.4 ou superior com o app aberto pela Tela de Início.
- O par de chaves VAPID é configurado no `.env`; trocá-lo invalida as inscrições existentes e exige reativar as notificações em cada dispositivo.

## Modo demonstração

Com `npm run build:demo`, o painel usa um mock local em [`apps/web/src/demo`](../apps/web/src/demo) e roda sem API, MongoDB, WAHA ou OpenRouter. O login aceita qualquer usuário e senha, tudo fica em memória e volta ao início ao recarregar, e o WebSocket é ignorado (as conversas se atualizam por requisições REST). Esse modo é usado na vitrine pública e nunca entra no build de produção.

## Limites e cuidados

- A integração WAHA/GOWS com o WhatsApp é não oficial e pode sofrer desconexões ou limitações da plataforma.
- O MongoDB guarda contas, configurações, estado das conversas, pedidos e metadados — não o histórico completo de mensagens.
- O acesso por HTTP transmite login e conversas sem criptografia; use HTTPS em qualquer ambiente com clientes reais.
- Segredos (`COOKIE_SECRET`, `WAHA_API_KEY`, `VAPID_PRIVATE_KEY`, `OPENROUTER_API_KEY`) nunca devem ir para o frontend, o banco ou o Git.
