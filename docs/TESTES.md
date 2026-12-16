# Testes do AtendIA

Este documento resume as camadas de teste, o que cada uma cobre e como executá-las sem enviar mensagens reais ao WhatsApp.

## Camadas

| Camada | Comando | Dependências | O que valida |
|---|---|---|---|
| Unitário e de componentes de API | `npm test` | Nenhuma (sem Mongo, rede ou WAHA) | Regras de pedido, extração/decisão da IA mockada, entrega/Uber, notificações, período/fuso e consolidação das sugestões de conhecimento, segurança, agenda, textos, contrato de índices e sincronização da documentação do banco, além das demais regras da API |
| Navegador demo | `npm run test:e2e` | Chrome instalado; Playwright sobe o Vite em `5174` | Login demo, Início operacional (pendências e atalhos), Resultados (seções, gráficos e períodos), fila de Pedidos, detalhes, sugestões pelas conversas (segundo plano, notificação e mobile), clique em notificações e deep links, validação de UF/CEP na entrega avulsa e layout mobile |
| Navegador live | `npm run test:e2e:live` | API em `8787`, web em `5173`, Mongo e OpenRouter | Conversa real na simulação, sem WhatsApp: modalidade não repetida, endereço, resumo e pedido com selo **Teste** |
| IA real por script | `npm run test:ai` | API em `8787`, Mongo e OpenRouter | Cenários de entrega e de Uber pronta via simulação, com relatório em `.tmp/ai-eval/` |
| Smoke de integração | `node scripts/integration-smoke.mjs` | API compilada, Mongo e WAHA local | Login, isolamento de contas, configurações, entrega/Uber, pedidos, comandos e webhooks |
| Navegador manual | — | WhatsApp/Mongo/WAHA reais | Homologação com número real, áudio recebido e eventos do WhatsApp |

Os testes da API ficam em `apps/api/test` e espelham as pastas de `apps/api/src` (`ai/`, `db/`, `delivery/`, `integrations/`, `services/`, `utils/`). A organização completa está em [`apps/api/README.md`](../apps/api/README.md).

`npm test` é o único comando obrigatório no fluxo normal e deve permanecer determinístico.

## Fluxo de pedido coberto

- Itens, entrega/retirada, endereço e horário acumulados no mesmo rascunho.
- Resposta curta “entrega” ou “retirada” mesmo quando a extração falha.
- Ordem dos campos: nunca pede horário antes do endereço e nunca repete um campo já preenchido.
- Uma única confirmação antes de criar o pedido; mudança de endereço na mesma mensagem exige novo resumo.
- Pagamento: total zero bloqueia; pedido zerado com entrega permite pagar somente a entrega.
- Uber pronta: assume a UF da loja (MS por padrão) e pede CEP e bairro uma única vez; se o cliente não souber, o pedido segue e a equipe completa.
- Uber desligada: não pede CEP, UF, bairro, complemento nem referência. Com Uber configurada, a simulação calcula e persiste a cotação como o fluxo real.
- Endereço da loja com CEP é pré-requisito para a cotação (UF padrão MS); o payload da Uber usa UF real, CEP normalizado, complemento separado e referência em `dropoff_notes`.

## Contas temporárias

As suítes live criam uma conta `e2e_<timestamp>` e removem todos os dados ao final. Nenhuma conta real é usada. O teste de navegador usa `scripts/e2e-account.ts` no setup/teardown; o script de IA faz a limpeza no `finally`.

## Limpeza manual

Se uma execução for interrompida, confira se restaram contas `e2e_*` e pedidos `origin: 'simulation'`; ambos são temporários e podem ser removidos por conta. Nunca remova dados da conta principal.

## Comandos de fechamento

```sh
npm run lint
npm run typecheck
npm test
npm run build
VITE_DEMO=true npm run build -w @atendia/web
```
