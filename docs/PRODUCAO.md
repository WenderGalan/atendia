# Colocar o Atendia em produção

Este guia instala o painel, a API, o MongoDB e o WAHA em um servidor Linux usando Docker Compose. Para produção, o arquivo de configuração é **`.env.prod`**. O `.env` da raiz é usado no desenvolvimento local.

## 1. Prepare o servidor

Instale Git, Docker Engine e o plugin Docker Compose. Confira se `git`, `docker` e `docker compose` funcionam no terminal. Tenha um IP público ou domínio e libere no firewall somente a porta usada para acessar o painel (80 no exemplo abaixo). Não exponha as portas 27017 (MongoDB) e 3000 (WAHA).

O Compose usa a imagem WAHA para `linux/amd64`; prefira um servidor x86_64. Em ARM, é necessária emulação amd64.

## 2. Clone o repositório

```sh
git clone https://github.com/WenderGalan/atendia.git
cd atendia
```

## 3. Crie e configure o ambiente

```sh
cp .env.prod.example .env.prod
nano .env.prod
```

No arquivo, ajuste:

- `APP_PORT`: porta pública da aplicação; o padrão é `80`.
- `WEB_ORIGIN`: uma ou mais origens **exatas** que serão abertas no navegador, separadas por vírgula e sem `/` no final. Inclua a porta quando necessária. Exemplo: `http://192.168.31.2:8082,https://atendia.wendergalan.com.br`.
- `COOKIE_SECRET`, `WAHA_API_KEY` e `WAHA_WEBHOOK_SECRET`: três valores aleatórios **diferentes**. Execute `openssl rand -hex 32` três vezes e cole um resultado em cada campo.
- `BUSINESS_TIME_ZONE`: fuso horário da operação, se for diferente do exemplo.
- `OPENROUTER_API_KEY` e `OPENROUTER_TEXT_MODEL`: preencha se quiser usar respostas com IA. Para transcrição de áudio, preencha também `OPENROUTER_TRANSCRIPTION_MODEL`. A automação começa desligada e pode ser ativada depois no painel.

Proteja o arquivo e valide a configuração:

```sh
chmod 600 .env.prod
docker compose --env-file .env.prod -f docker-compose.prod.yml config --quiet
```

Guarde os segredos fora do Git. O arquivo `.env.prod` já está no `.gitignore`.

## 4. Inicie a aplicação

```sh
./update.sh
```

Na primeira execução, o script baixa as imagens, constrói a aplicação e aguarda os serviços ficarem saudáveis. Para conferir:

```sh
docker compose --env-file .env.prod -f docker-compose.prod.yml ps
```

## 5. Crie o primeiro usuário

```sh
docker compose --env-file .env.prod -f docker-compose.prod.yml exec api node apps/api/dist/cli.js create
```

Informe **nome**, **login** e **senha** quando solicitado. A senha não aparece no terminal e deve ter pelo menos 6 caracteres. Repita o comando para criar outras contas.

## 6. Entre no painel

Abra um dos endereços definidos em `WEB_ORIGIN` e entre com o login e a senha criados. Em **Configurações → Conectar WhatsApp**, leia o QR Code com o WhatsApp do celular. Depois, cadastre o conteúdo em **Conhecimento** e teste o atendimento.

**Antes de usar com clientes, configure HTTPS com um domínio e um proxy reverso**, encaminhando também `/ws` com suporte a WebSocket. Inclua `https://seu-dominio` em `WEB_ORIGIN`, reinicie a aplicação e libere apenas a porta HTTPS no firewall. Acesso por HTTP transmite login, senha e conversas sem criptografia; a instalação do painel como PWA no celular também requer HTTPS.

## Operação básica

Para atualizar o código e reiniciar os serviços, execute `./update.sh` na pasta do projeto. Para ver os logs:

```sh
docker compose --env-file .env.prod -f docker-compose.prod.yml logs -f api waha
```

Faça backup dos volumes Docker `mongo_data` e `waha_data` e guarde uma cópia segura de `.env.prod`. Os volumes contêm dados da aplicação e sessões do WhatsApp.
