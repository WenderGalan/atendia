# AGENTS.md

Guia para agentes que trabalham neste repositório. Siga estas regras antes de alterar código.

## Visão geral

AtendIA é uma central de atendimento via WhatsApp. Monorepo com npm workspaces:

- `apps/api`: Fastify + TypeScript + Mongoose, integração com WAHA e OpenRouter.
- `apps/web`: Vue 3 + Vite + Tailwind, PWA instalável.
- `apps/web/public/sw.js`: service worker (cache, push e clique em notificação).
- `apps/web/src/demo`: mock da API usado apenas no build de demonstração (`VITE_DEMO=true`).
- `scripts`: smoke tests de integração.
- `docs`: documentação de produção e status.

## Comandos obrigatórios

Execute na raiz. Antes de finalizar qualquer tarefa:

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

Outros comandos úteis:

```sh
npm run dev:api
npm run dev:web
npm run lint:fix
```

Não troque npm por pnpm/yarn. Não crie scripts paralelos sem necessidade.

## Modo demonstração (vitrine)

O build de vitrine (Vercel, GitHub Pages) roda sem API real: com `VITE_DEMO=true` o frontend usa um mock local em `apps/web/src/demo/`, onde `api.ts` responde `/api/*` e `data.ts` guarda os dados fictícios. Em qualquer outro build o import `@/demo/api` é trocado por `src/demo/disabled.ts` (alias em `vite.config.ts`) e o mock fica fora do bundle.

**Sempre que a estrutura do frontend ou da API mudar, corrija o mock no mesmo trabalho.** Atualize `apps/web/src/demo/api.ts` e `data.ts` quando houver:

- rota nova, ou campo novo/renomeado consumido pelo painel (`useAppController.ts`, `HomePage.vue`, `ResultsPage.vue` e componentes);
- mudança em conversas, mensagens, estado do atendimento (IA/aguardando/humano), sessão do WhatsApp ou indicadores das telas Início e Resultados;
- mudança em configurações, base de conhecimento, categorias, notificações ou simulação;
- mudança no formato de erro, status HTTP ou paginação por `cursor`.

Regras do mock:

- Responder no mesmo formato da API Fastify, incluindo `{ error }` com o status correto e listas com `nextCursor`.
- O modo demo não tem WebSocket: `connectWs` é ignorado. Se um fluxo passar a depender de evento em tempo real, ajuste a tela para funcionar com recarregamentos REST.
- Nunca copie nomes, telefones, conversas, e-mails ou chaves reais para as fixtures; os textos seguem português do Brasil.
- Valide os dois builds antes de finalizar: `npm run build:demo` (vitrine com mock, em `apps/web/dist-demo`) e `npm run build` (produção, em `apps/web/dist`). Os caminhos são separados para um build não sobrescrever o outro.
- O deploy de vitrine usa o `vercel.json` da raiz, que roda `npm run build:demo` e publica `apps/web/dist-demo`. Se o caminho ou o comando do build mudar, atualize o `vercel.json` e o `README.md`.

## Regras de interface

### Mobile first e estrutura das telas

- **Toda implementação é mobile first.** Projete e valide primeiro em 390×844 (toque, teclado e uma mão) e só depois adapte para desktop (1440×900). O desktop não pode introduzir padrões que o mobile não tenha.
- O título e o subtítulo da tela ficam na toolbar do app: `.desktop-toolbar` no desktop e `.mobile-header` no mobile. As páginas não repetem `<h1>`/subtítulo próprios no mobile; o espaço logo abaixo do header é para busca, filtros e conteúdo.
- No mobile, o header superior tem menu, título/subtítulo curto da página e sino de notificações. Não exiba logo/marca ali.
- Busca e ações da tela dividem a mesma linha no mobile sempre que couberem. “Atualizar” é ação secundária e pode ser um botão de ícone com `aria-label`; a ação principal da tela (“Nova entrega” etc.) fica na mesma barra. Quando houver mais de uma ação e não couber, a busca ocupa a linha e as ações ficam logo abaixo, alinhadas à direita.
- Cards de telas de trabalho (Pedidos, Entregas) seguem a mesma anatomia: resumo essencial, CTA principal, menu “Mais ações” e detalhes completos recolhidos atrás de “Ver detalhes” **no mobile e no desktop**. Evite cards longos que exigem muita rolagem para chegar à próxima ação.
- Listas operacionais exibem no máximo 10 itens inicialmente e oferecem “Carregar mais”/“Mostrar mais”. Mantenha a ordenação do mais recente para o mais antigo.
- Não use colunas fixas que fiquem vazias quando um bloco opcional não existe; prefira linhas e grades fluidas.
- Ícones de copiar são botões transparentes, sem borda/caixa, com área de toque de pelo menos 36 px e feedback por toast.
- Configurações usam submenus na própria árvore de navegação: o item “Configurações” expande as seções no menu lateral/drawer e a toolbar mostra o nome da seção ativa. Não crie uma lista de subseções dentro da página.
- Campos de mensagem com variáveis usam `components/settings/MessageEditor.vue`: as variáveis ficam em um menu suspenso **Variáveis**, com itens arrastáveis e clicáveis, e são inseridas no cursor (ou no ponto de soltura). Mostre somente o nome amigável da variável, sem a sintaxe técnica com chaves. Não repita a lista de variáveis em textos de ajuda.

### Ações e feedback

- Todo texto visível ao usuário deve estar em português do Brasil.
- **Botões de ação devem ficar alinhados à direita** (formulários, modais, cards e barras de ação).
- **Botões devem ter ícones informativos** de `lucide-vue-next` sempre que representarem uma ação (salvar, excluir, assumir, encerrar, notificar, cancelar, testar etc.).
- Ações destrutivas usam `btn-danger` ou `danger-link`, nunca o estilo primário, e ficam por último em menus de ações.
- Toda ação assíncrona precisa de feedback de carregamento: spinner no botão, texto de progresso (ex.: “Salvando…”), `:disabled` e, quando útil, `:aria-busy`.
- Toda ação deve terminar com feedback: toast de sucesso/erro (`showToast`) ou mensagem clara na tela. Não deixe cliques silenciosos.
- Nunca mostre mensagens técnicas cruas ao usuário; traduza erros para português.
- Modais de confirmação devem deixar explícito o efeito da ação, especialmente quando enviam mensagem ao cliente.
- Siga os padrões existentes em `apps/web/src/pages`, `components`, `composables/useAppController.ts` e `style.css`.
- Mantenha responsividade: mobile usa a toolbar do app; desktop usa `.desktop-toolbar`.
- Não adicione textos de funcionalidade futura (“em breve”, “chegará aqui”, placeholders de roadmap) em cards, telas ou layouts. Só mostre o que já existe e funciona.
- Toasts ficam no topo no mobile e no canto superior direito no desktop.
- A central de notificações fica no drawer lateral direito; configurações de push pertencem a ela, não à página de Configurações.
- Preserve acessibilidade: `aria-label`, `aria-busy`, `role="alert"`/`status`, foco visível e navegação por teclado.

## Regras de API

- A organização das pastas da API está documentada em [`apps/api/README.md`](apps/api/README.md). Novos endpoints seguem `http/schemas` → `services` → `http/controllers` → `http/routes`.
- Valide entradas com `zod`; nunca confie em `req.body`, `params` ou `query`.
- Rotas autenticadas usam o `userId` injetado pelo hook de sessão; não aceite `userId` do cliente.
- Erros de negócio devem ser mensagens curtas em português.
- Nunca registre segredos, cookies, tokens, chaves ou conteúdo sensível em logs.
- Comparações de segredos usam `safeEqual`. Não use `===` para tokens.
- Respeite rate limits existentes; ações caras de IA já têm limites próprios.
- Novos endpoints devem reaproveitar `schema(...)` para documentação OpenAPI.
- Use ESM com extensão `.js` nos imports do `apps/api` (NodeNext).
- Modelos Mongoose devem seguir as [regras de banco de dados](#regras-de-banco-de-dados).
- Alterações de ambiente devem ser refletidas em `.env.example`/`.env.prod.example` e no `README.md`.

## Regras de IA (OpenRouter)

- Toda chamada ao OpenRouter passa por `apps/api/src/ai/client.ts`. Não use `fetch` direto em rotas, engine, simulação, workers ou scripts.
- Todo texto enviado ao modelo fica em `apps/api/src/ai/prompts.ts`, em constante ou builder nomeado. Não embuta prompt em regra de negócio.
- Ao adicionar uma chamada, registre a tarefa em `AI_TASKS` em `client.ts` com formato de resposta, timeout, limite de saída, temperatura/raciocínio e provedor.
- Reaproveite `PROMPT_LIMITS` e os helpers de preparação/truncamento de `prompts.ts`; não envie histórico, pergunta ou resposta de tópico sem limite.
- Preserve o prefixo estável dos prompts: instruções estáticas antes de data/hora, tópicos, rascunho, pedido existente e histórico. Isso permite cache de prompt nos provedores compatíveis.
- Não duplique no prompt dados que já estão em outra seção; em especial, instruções adicionais e pedido existente.
- Toda chamada deve ser rastreável pelo log de uso de `client.ts` (`aiTask`, modelo, tokens, cache, custo e duração). Nunca registre prompt, mensagem, telefone, chave ou outro dado sensível.
- Chave e modelos continuam somente no `.env`; nunca no frontend, banco ou logs.
- Antes de criar uma chamada, verifique se um short-circuit determinístico, cache local ou chamada existente resolve o caso. Evite chamadas em paralelo desnecessárias.
- Cada tarefa nova precisa de teste determinístico com `fetch` mockado. Mudanças de prompt ou de regra de pedido devem rodar também `npm run test:ai` quando houver OpenRouter disponível.
- Novos modelos, variáveis de ambiente ou provedores exigem atualização de `.env.example`, `.env.prod.example`, `README.md` e validação em `validateModels`.
- Não crie endpoint de IA fora do padrão de autenticação, rate limit e mensagens de erro em português já usados pela API.

## Regras de banco de dados

- A documentação de cada coleção fica em [`docs/BANCO-DE-DADOS.md`](docs/BANCO-DE-DADOS.md). Ao criar, remover ou renomear uma coleção, ou mudar campos, índices, TTL e retenção, atualize esse arquivo no mesmo trabalho.
- Toda coleção de domínio deve ter `userId` e toda consulta deve incluir esse escopo; índices de consulta por conta começam por `userId`.
- Só crie índice quando houver filtro ou ordenação real de rota/job. Declare no `schema.index(...)` e registre na documentação para qual consulta ele serve.
- Índices únicos exigem justificativa de unicidade e checagem de dados legados; use índice não único quando a unicidade puder falhar em bases existentes.
- Modelos novos devem usar nome explícito de coleção e `timestamps: true` quando fizer sentido.
- O teste `apps/api/test/db/database.test.ts` falha quando uma coleção não está documentada; não contorne o teste sem atualizar a documentação.

## Regras de WhatsApp/WAHA

- Normalize identificadores de chat com `canonicalChatId`; o WAHA pode enviar `@lid`, `@s.whatsapp.net` e `@c.us`.
- Só trate chats privados via `privateChat`.
- Nunca descarte eventos por falta de `payload.chatId`; derive o chat pelos campos do WAHA.
- Presença “digitando” deve iniciar ao enfileirar/processar e parar ao responder, cancelar ou encaminhar.
- Handoffs devem gerar notificação persistida e push para os dispositivos inscritos.
- Não envie mensagens reais ao cliente em testes automatizados.

## Regras de conversa com o cliente

- Nunca exponha ao cliente informações internas de configuração do projeto, da loja ou do atendimento: UF/estado assumido, cidade padrão, endereço da loja, flags, limites, provedores, credenciais, nomes de campos ou detalhes técnicos.
- Peça somente o dado necessário para concluir a ação. Exemplo: para calcular a entrega, peça o CEP e o bairro; não explique que a UF será assumida pela loja.
- Se o cliente não informar um dado opcional ou que tenha padrão interno, siga o fluxo e trate isso internamente, sem justificar com configuração do projeto.
- A IA pode confirmar dados que o próprio cliente informou, mas não deve revelar como o sistema ou a loja está configurado.

## Notificações push

- VAPID público pode ir ao cliente; `VAPID_PRIVATE_KEY` é segredo do servidor.
- Alterar o par VAPID invalida inscrições existentes; documente que é preciso reativar.
- Inscrições inválidas (`401`, `403`, `404`, `410`) devem ser removidas.
- O clique na notificação deve abrir a central/conversa via deep link `?chat=<chatId>`.
- Testes de push também devem aparecer na central de notificações.
- Toda notificação nova deve ter uma opção para ligar/desligar em **Configurações → Notificações**, na seção do assunto correspondente, ligada por padrão. O código deve consultar essa preferência antes de persistir a notificação na central e antes do push. Atualize o mock de demonstração, a documentação do banco, `docs/FUNCIONALIDADES.md` e os testes no mesmo trabalho.

## Segurança

- Nunca commite `.env`, `.env.prod`, chaves, sessões do WhatsApp ou dados de clientes.
- Nunca exponha `VAPID_PRIVATE_KEY`, `WAHA_API_KEY`, `COOKIE_SECRET` ou chaves OpenRouter no frontend.
- Não adicione dependências sem necessidade; prefira o que já existe no projeto.
- Não altere `docker-compose.prod.yml` para publicar MongoDB/WAHA publicamente.

## Testes e qualidade

- Lógica de API deve ter testes em `apps/api/test` quando houver regra relevante.
- Testes devem ser determinísticos; evite depender de rede/WAHA real.
- Não reduza cobertura de testes existentes sem justificativa.
- Corrija lint/typecheck/test/build antes de considerar a tarefa concluída.

## Git

- Não faça commit, push, amend ou PR sem solicitação explícita.
- Preserve mudanças existentes de terceiros; não reformate arquivos inteiros só por estilo.
- Mantenha mensagens de commit curtas e no padrão do repositório quando solicitado.
