# Atendia

Uma central de atendimento via WhatsApp para organizar conversas, responder clientes e passar o atendimento para uma pessoa quando necessário. É um projeto pessoal e aberto, pensado para quem quer começar com um fluxo simples: conectar um número, cadastrar respostas confiáveis e acompanhar tudo em um painel.

> **Estado do projeto:** MVP em desenvolvimento. O ambiente atual roda localmente com Node.js, MongoDB e WAHA via Docker. Ainda não há instalador Windows nem homologação completa com um número de WhatsApp real. Veja [o status da implementação](docs/STATUS-IMPLEMENTACAO.md).

## O que o Atendia faz

- Reúne conversas privadas do WhatsApp em um painel responsivo, com envio manual de mensagens e atualização em tempo real.
- Conecta um número por conta por QR Code. Cada conta mantém suas próprias conversas, configurações e base de conhecimento.
- Usa tópicos cadastrados para orientar respostas automáticas por OpenRouter. Também pode sugerir respostas e criar rascunhos de tópicos para revisão.
- Transcreve áudio quando há um modelo compatível e encaminha para atendimento humano quando falta informação confiável.
- Permite assumir ou encerrar conversas pelo painel ou por comandos enviados como resposta a uma mensagem do cliente no WhatsApp. Também oferece avisos e encerramento por inatividade.
- Permite definir horários semanais do atendente, com até quatro intervalos por dia e virada da meia-noite. Fora da agenda, novas conversas na automação são encaminhadas com a mensagem de indisponibilidade. A agenda pode ser preenchida manualmente ou sugerida pela IA para revisão.

A automação começa **desligada** em cada conta. O painel pode ser usado para atendimento manual antes de configurar a IA.

## Capturas de tela

| Login | Início |
| --- | --- |
| ![Tela de login](images/01-login.jpg) | ![Painel inicial com indicadores](images/02-inicio.jpg) |

| Conversas | Conhecimento |
| --- | --- |
| ![Conversas e atendimento](images/03-conversas.jpg) | ![Base de conhecimento](images/04-conhecimento.jpg) |

| Configurações | Aparência e personalização |
| --- | --- |
| ![Configurações da conta](images/06-configuracoes.jpg) | ![Seleção de tema claro ou escuro](images/07-personalizacao.jpg) |

| Central de notificações | Tema escuro |
| --- | --- |
| ![Central de notificações](images/08-notificacoes.jpg) | ![Configurações no tema escuro](images/09-tema-escuro.jpg) |

| Conversas no tema escuro | |
| --- | --- |
| ![Conversas no tema escuro](images/10-conversas-tema-escuro.jpg) | |

## Como funciona

```text
WhatsApp ↔ WAHA/GOWS ↔ API Fastify ↔ painel Vue
                         │
                         ├── MongoDB: contas, configurações, tópicos e estado
                         └── OpenRouter: respostas e transcrição, quando ativados
```

O MongoDB não guarda uma cópia integral das mensagens: o histórico é consultado no WAHA sob demanda. O OpenRouter é um serviço externo e pode ter custos de uso. A integração WAHA/GOWS com WhatsApp é não oficial e pode sofrer desconexões ou limitações da plataforma.

## Requisitos

Node.js 24+, npm 11+ e Docker Desktop (somente para MongoDB e WAHA no desenvolvimento). Internet é necessária para WhatsApp e OpenRouter.

## Começar a usar localmente

```sh
npm install
cp .env.example .env
```

Edite `.env` e substitua os três segredos de exemplo. Gere valores aleatórios independentes para `COOKIE_SECRET`, `WAHA_API_KEY` e `WAHA_WEBHOOK_SECRET` (por exemplo, com `openssl rand -hex 32` para cada um); o primeiro precisa ter ao menos 32 caracteres e o último, 24. O Compose e a API usam a mesma `WAHA_API_KEY`. A data atual informada à IA usa o fuso `BUSINESS_TIME_ZONE` (padrão: `America/Campo_Grande`). Ajuste esse valor para o fuso da loja. Para usar IA, defina `OPENROUTER_API_KEY` e `OPENROUTER_TEXT_MODEL`; para ler imagens recebidas, defina `OPENROUTER_IMAGE_MODEL` (por exemplo, `google/gemini-2.5-flash-lite`); a transcrição também exige `OPENROUTER_TRANSCRIPTION_MODEL` compatível. Esses valores não são alterados pelo painel e exigem reinício da API após edição. Imagens JPG, PNG, WebP e GIF recebidas no WhatsApp são descritas pelo modelo visual antes da resposta; a simulação local também permite anexar imagens de até 5 MB. A IA só confirma preços e promoções se houver informação correspondente na base de conhecimento. **Nunca publique `.env`, chaves ou sessões do WhatsApp.** O `.env` já está no `.gitignore`.

As notificações push do PWA são opcionais. Para ativá-las, gere um par de chaves VAPID uma única vez com `npx web-push generate-vapid-keys --json` e preencha no `.env`:

```env
VAPID_PUBLIC_KEY=chave-publica-gerada
VAPID_PRIVATE_KEY=chave-privada-gerada
VAPID_SUBJECT=mailto:seuemail@seudominio.com
```

`VAPID_SUBJECT` deve ser um `mailto:` com e-mail real ou uma URL `https:`. Use sempre o mesmo par: trocar as chaves invalida as inscrições existentes e exige reativar as notificações em cada dispositivo. No celular, push exige HTTPS (ou localhost) e, no iPhone, iOS 16.4 ou superior com o app aberto pelo ícone na Tela de Início. Essas variáveis não são obrigatórias para o restante do sistema funcionar.

```sh
docker compose up -d
npm run user:create
```

A criação da conta pede nome, login e senha no terminal; a senha não é exibida. Em seguida, inicie a API e o painel em **dois terminais**, na raiz do projeto:

```sh
npm run dev:api
```

```sh
npm run dev:web
```

Abra <http://127.0.0.1:5173> ou `http://IP_DA_SUA_MAQUINA:5173` em outro dispositivo na mesma rede e entre com a conta criada. O Vite escuta na rede local e encaminha `/api` e `/ws` para a API em loopback; libere a porta 5173 no firewall se necessário. A documentação OpenAPI fica em <http://127.0.0.1:8787/docs> no ambiente de desenvolvimento. Caso as portas padrão estejam ocupadas, ajuste `MONGO_HOST_PORT` com `MONGO_URL`, ou `WAHA_HOST_PORT` com `WAHA_URL`, no `.env`. O Compose publica MongoDB e WAHA somente em `127.0.0.1`; a API também escuta apenas nesse endereço. No Apple Silicon, WAHA roda sob emulação `linux/amd64`.

A CLI oferece `npm run user:create`, `npm run user:list`, `npm run user:delete`, `npm run user:reset-password` e `npm run user:disable`. O comando `user:delete` lista os usuários, pede o número da conta e confirma pelo login antes de excluir a conta, sua sessão WhatsApp e seus dados associados. Use `npm run lint` para conferir a formatação do código e `npm run lint:fix` para padronizar automaticamente TypeScript, JavaScript, Vue, CSS, HTML e JSON. No painel, clique no seu nome no menu lateral, ou em **Minha conta** logo abaixo de Configurações, para editar nome, usuário e foto do perfil e trocar a senha; a troca de senha encerra as outras sessões abertas. No painel, abra **Configurações → Conectar WhatsApp**. No celular, use **WhatsApp → Aparelhos conectados → Conectar um aparelho** para ler o QR Code. Se estiver vendo o painel nesse mesmo celular, escolha **Código no celular**, informe o número com DDI e DDD e digite no WhatsApp o código exibido. O botão **Desconectar** faz logout do dispositivo vinculado e remove as credenciais da sessão no WAHA. A opção por código exige recriar o contêiner WAHA após atualizar o Compose (`docker compose up -d --force-recreate waha`), pois o nome personalizado do dispositivo foi removido para compatibilidade com esse pareamento. As nove categorias iniciais são criadas automaticamente por conta. Em **Conhecimento**, o campo de categorias do tópico permite selecionar as existentes, digitar uma nova (criada ao pressionar Enter) e marcar mais de uma categoria por tópico. Depois, adicione tópicos verificados e teste o atendimento manual. Para iniciar a automação, configure a chave e os modelos no `.env` e ative **Respostas automáticas ativas** em **Configurações**. Os modelos de texto e transcrição são validados separadamente contra o catálogo atual do OpenRouter. Os comandos de assumir e encerrar aceitam um comando por linha, até dez por ação.

## Acesso mobile e PWA

O frontend é responsivo e tem menu lateral por botão no celular. O build inclui manifesto, ícones 192/512 e service worker para instalar como PWA. A interface pode abrir sem rede depois do primeiro carregamento, mas conversas, envio e configurações precisam da API online.

Para servir frontend e API pela mesma origem local, execute `npm run build` e depois `WEB_ORIGIN=http://127.0.0.1:8787 NODE_ENV=production npm run start -w @atendia/api`. A API serve `apps/web/dist`. Para acesso por outros dispositivos, configure `API_HOST=0.0.0.0` e `WEB_ORIGIN=https://seu-dominio` no `.env`, reinicie a API e publique somente a porta da aplicação por um proxy HTTPS confiável. O proxy deve encaminhar também `/ws` com upgrade WebSocket; mantenha MongoDB e WAHA em loopback. Teste local em `127.0.0.1` funciona sem HTTPS, mas a instalação do PWA no celular exige uma origem segura. O QR Code do WhatsApp precisa ser lido com o celular a partir de outra tela.

## Vitrine estática (modo demonstração)

Para publicar uma demonstração clicável do painel sem servidor — por exemplo no Vercel, como vitrine do repositório — use o build de demonstração. Ele troca a API real por um mock local com dados fictícios em memória, sem MongoDB, WAHA ou OpenRouter:

```sh
VITE_DEMO=true npm run build -w @atendia/web
```

O resultado fica em `apps/web/dist` e pode ser servido por qualquer hospedagem estática. No Vercel, basta importar o repositório: o [`vercel.json`](vercel.json) da raiz já define `npm ci`, o build de demonstração (com `VITE_DEMO=true` no próprio comando) e a saída em `apps/web/dist`, então não é preciso configurar nada no painel. Mantenha a Root Directory na raiz do repositório, que é o padrão. Para publicar o painel apontando para uma API real, troque o `buildCommand` do `vercel.json` por `npm run build -w @atendia/web`. Não configure `OPENROUTER_API_KEY`, `WAHA_API_KEY`, `COOKIE_SECRET` ou chaves VAPID nesse projeto: a demonstração não usa nenhuma delas.

No modo demonstração o login aceita qualquer usuário e senha e a interface avisa que os dados são fictícios. Tudo roda no navegador: nenhuma mensagem é enviada ao WhatsApp, o estado volta ao início ao recarregar e não há WebSocket, então as conversas se atualizam por requisições REST. Sem `VITE_DEMO`, o build normal continua apontando para a API real e não inclui o mock.

## Produção com Docker Compose (Oracle Cloud)

O projeto já usa Vue/Vite e a API Fastify serve o build do painel. Portanto, não precisa de Next.js nem de um proxy para separar web e API: a porta publicada atende `/`, `/api` e `/ws` no mesmo IP. MongoDB e WAHA se comunicam com a API pelos nomes `mongo`, `waha` e `api` na rede privada do Compose, sem passar pelo IP público.

No servidor Linux com Git e Docker Engine + plugin Compose instalados, clone o repositório e crie o arquivo de produção:

```sh
git clone https://github.com/WenderGalan/atendia.git
cd atendia
cp .env.prod.example .env.prod
```

Edite `.env.prod`: substitua `SEU_IP_PUBLICO` pelo IP público fixo da instância, sem barra no fim; gere três segredos independentes com `openssl rand -hex 32`; e configure OpenRouter se quiser usar IA. Para notificações push, defina também `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT` no `.env.prod` (veja a seção de uso local). `WEB_ORIGIN` aceita origens exatas separadas por vírgula, incluindo a porta quando necessária (por exemplo, `http://192.168.31.2:8082,https://atendia.wendergalan.com.br`). Abra somente a porta necessária no firewall da instância e nas regras de ingresso da Oracle Cloud. A porta padrão é 80. Não publique 27017 nem 3000.

Execute o primeiro deploy e as atualizações seguintes com:

```sh
./update.sh
```

O script valida a configuração, executa `git pull --ff-only`, baixa as imagens de MongoDB e WAHA, reconstrói a aplicação e espera os serviços ficarem saudáveis. Ele interrompe a atualização se houver alterações locais versionadas; mantenha a configuração específica do servidor em `.env.prod`, que está ignorado pelo Git. Na primeira instalação, crie o usuário:

```sh
docker compose --env-file .env.prod -f docker-compose.prod.yml exec api node apps/api/dist/cli.js create
```

Para ver logs e estado:

```sh
docker compose --env-file .env.prod -f docker-compose.prod.yml ps
docker compose --env-file .env.prod -f docker-compose.prod.yml logs -f api waha
```

Acesse `http://SEU_IP_PUBLICO/`. O acesso por HTTP e IP funciona para o painel e a API, mas transmite credenciais e conversas sem criptografia; para uso real, configure HTTPS com domínio e proxy reverso, encaminhando `/ws` como WebSocket, e altere `WEB_ORIGIN` para a origem HTTPS. PWA no celular também exige HTTPS (ou localhost). O script não apaga volumes; `mongo_data` e `waha_data` precisam de backups regulares. O primeiro build requer espaço em disco e RAM suficientes no servidor. A imagem WAHA `latest` disponível em novembro de 2026 publica somente `linux/amd64`; use uma instância Oracle x86_64 ou instale emulação amd64 no host ARM antes de executar o Compose. Em ARM, o WAHA pode consumir mais CPU e memória.

## Verificações

```sh
npm run typecheck
npm test
npm run build
```

Com API, MongoDB e WAHA ativos, `node scripts/integration-smoke.mjs` verifica login, isolamento entre contas, comandos e logout; `node scripts/waha-smoke.mjs` verifica criação de sessão GOWS, webhook autenticado e QR. Ambos removem seus dados temporários. A homologação com um número real e OpenRouter precisa de credenciais e mensagens reais.

## Dados e backup

MongoDB e sessões WAHA usam volumes Docker de desenvolvimento (`atendia_mongo_data` e `atendia_waha_data`). Faça backup de ambos com os serviços parados ou com ferramentas consistentes de snapshot; proteja os arquivos, pois podem conter dados de clientes e sessões WhatsApp. Proteja e faça backup do `.env`, que contém os segredos e modelos OpenRouter. A restauração precisa repor os dois volumes e os mesmos segredos de ambiente.

O MongoDB não armazena histórico completo de mensagens. Ele contém somente usuários, configurações, metadados de sessão, estado das conversas, categorias, tópicos e jobs. Em Conhecimento, “Sugerir pelas conversas” consulta a quantidade escolhida de chats privados recentes no WAHA (de 1 a 100, padrão 20) e envia trechos de texto à OpenRouter quando a análise é acionada; sugestões exigem revisão e salvamento individual. As cinco respostas rápidas ficam em `apps/web/src/constants/quickReplies.ts`.

Os testes com um número real de WhatsApp e o fluxo completo de áudio recebido ainda estão pendentes. Veja [o status de implementação](docs/STATUS-IMPLEMENTACAO.md) para os cenários ainda não homologados.

## Estrutura do projeto

- `apps/api`: API Fastify, regras de atendimento e integrações.
- `apps/web`: painel Vue e PWA.
- `scripts`: verificações de integração.
- `docs`: estado da implementação. A [especificação do MVP](ATENDIA_ESPECIFICACAO_MVP.md) registra as decisões e o escopo planejado.

## Licença

O código deste repositório está sob a [licença MIT](LICENSE.md). WAHA, MongoDB, OpenRouter e demais dependências possuem suas próprias licenças e termos de uso.
