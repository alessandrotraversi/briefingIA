# Catraca — do brief ao produto em modo agente

MVP de venda de ingressos para eventos pequenos (shows em bar, workshops, meetups), construído por agentes a partir do brief, com PRD, specs, contratos, waves (uma paralela) e avaliação independente por feature.

## Como rodar

**Pré-requisitos:** Docker (com Compose v2), Git e Node.js LTS (≥ 22.13). Porta **3000** livre. Nenhuma chave de pagamento é necessária: o modo padrão usa o gateway **simulado**.

| Ação | Comando |
|---|---|
| Subir tudo (build, container, seed) | `npm run up` |
| Derrubar tudo | `npm run down` (use `npm run down -- --volumes` para apagar os dados) |
| Gates (sintaxe, compose, testes automatizados) | `npm run gates` |
| Fluxo do avaliador automatizado (produto no ar, ~2–3 min) | `npm run flow` |

```bash
git clone https://github.com/alessandrotraversi/briefingIA.git && cd briefingIA
npm run up      # produto em http://localhost:3000 com a seed carregada
npm run gates   # passa na main
npm run down
```

Não há `npm install`: o projeto não tem dependências npm (só módulos nativos do Node). A seed roda automaticamente no boot do container e é idempotente.

## Endereços

| | URL |
|---|---|
| Produto (`$WEB`) | http://localhost:3000 |
| API de parceiros (`$API`) | http://localhost:3000 (rotas em `/api/partner/...`) |
| Healthcheck | http://localhost:3000/health |

## Credenciais (seed)

| Papel | E-mail | Senha |
|---|---|---|
| Organizador A | `org.a@catraca.dev` | `catraca123` |
| Organizador B | `org.b@catraca.dev` | `catraca123` |
| Participante | `participante@catraca.dev` | `catraca123` |
| Chave de parceiro (`$KEY`, header `X-Api-Key`) | `catraca-parceiro-dev-key` | — |

Cartões do gateway simulado: final `0001` aprova (2–5 s), `0002` recusa (2–5 s), `0003` aprova (30–40 s), `0004` recusa (30–40 s), qualquer outro recusa (2–5 s). Número com 16 dígitos.

## Mapa dos artefatos

| Artefato | Onde |
|---|---|
| PRD (features, provides/consumes, grafo, waves, critérios por feature e cross-feature, fora de escopo) | [`docs/prd.md`](docs/prd.md) |
| F01 Fundação | [`docs/features/F01-fundacao/`](docs/features/F01-fundacao/) — `spec.md`, `plan.md`, `contract.md`, `reports/` |
| F02 Eventos | [`docs/features/F02-eventos/`](docs/features/F02-eventos/) |
| F03 Compra e gateway | [`docs/features/F03-compra/`](docs/features/F03-compra/) |
| F04 API de parceiros | [`docs/features/F04-api-parceiros/`](docs/features/F04-api-parceiros/) |
| F05 Check-in | [`docs/features/F05-checkin/`](docs/features/F05-checkin/) |
| F06 Cancelamento | [`docs/features/F06-cancelamento/`](docs/features/F06-cancelamento/) |
| F07 Painel | [`docs/features/F07-painel/`](docs/features/F07-painel/) |
| Arquivo de estado | [`project-state.json`](project-state.json) |
| Porta de entrada dos agentes | [`AGENTS.md`](AGENTS.md) (o [`CLAUDE.md`](CLAUDE.md) aponta para ele) |
| Protocolo de avaliação | [`docs/evaluation-protocol.md`](docs/evaluation-protocol.md) |
| Fluxo do avaliador automatizado | [`scripts/evaluator-flow.js`](scripts/evaluator-flow.js) |

### PRs da wave paralela (wave 4)

As quatro features da wave 4 foram implementadas **ao mesmo tempo por quatro agentes**, cada um na sua branch e `git worktree`, e integradas à `main` por PR (conflito em `src/server.js`, no registro das features, resolvido na integração):

| PR | Feature | Branch |
|---|---|---|
| [#1](https://github.com/alessandrotraversi/briefingIA/pull/1) | F04 API de parceiros | `feat/F04-api-parceiros` |
| [#2](https://github.com/alessandrotraversi/briefingIA/pull/2) | F05 Check-in | `feat/F05-checkin` |
| [#3](https://github.com/alessandrotraversi/briefingIA/pull/3) | F06 Cancelamento | `feat/F06-cancelamento` |
| [#4](https://github.com/alessandrotraversi/briefingIA/pull/4) | F07 Painel | `feat/F07-painel` |

Prova de paralelismo: o primeiro commit de cada PR (11:18:58–11:18:59 UTC) é anterior ao último commit de todos os outros (11:19:51–11:20:07 UTC). Waves 1–3 foram sequenciais (uma branch por feature, merge após o relatório aprovado). Depois do merge da wave 4, cada feature foi reavaliada na `main` e o fluxo completo do avaliador (`npm run flow`) passou.

## Decisões

**Stack e por quê.** Node.js 22 sem nenhuma dependência npm: `node:http` para o servidor (HTML renderizado no servidor, sem build de front), `node:sqlite` para o banco e `node:test` para os testes. A máquina do avaliador só tem Node, Docker e Git; sem dependências não há `npm install`, registry ou compilação nativa que possa falhar na subida, e o mesmo código roda no container (`node:22-alpine`, via `docker compose`) e direto no host (testes/gates). SQLite em arquivo num volume Docker basta para o MVP local e dá transações com lock de escrita, que é o que R07 precisa.

**Como R07 foi garantida sob concorrência.** Em três camadas:
1. A compra (`purchase` em `src/tickets.js`) é **síncrona de ponta a ponta**: validar, contar ocupadas, comparar com a lotação, inserir o ingresso e a linha de pagamento acontecem sem nenhum `await` no meio, e o Node atende uma requisição por vez nesse trecho — duas compras não intercalam.
2. Esse trecho roda em `BEGIN IMMEDIATE`, que pega o lock de escrita do SQLite **antes** da leitura: mesmo com mais de um processo, ler-contar-inserir é serializado.
3. Triggers no banco (`tickets_capacity_guard_ins/_upd`) abortam qualquer `INSERT`/`UPDATE` que faria pendentes + confirmados passarem da lotação, e `events_capacity_guard` impede reduzir a lotação abaixo das ocupadas (R03).
Prova: teste automatizado com 30 compras HTTP simultâneas em 5 eventos novos (`test/f03.test.js`), teste da API com 30 × 2 rodadas (`test/f04.test.js`) e o passo 15 do fluxo (`npm run flow`), executado várias vezes.

**Resposta assíncrona do gateway.** A compra grava o ingresso `pending` e, na mesma transação, uma linha em `payments` com o resultado simulado e o instante de resposta (`due_at`) — uma fila/outbox. A requisição responde na hora (202 na API, redirect na vitrine). Um `setTimeout` dispara a resposta no tempo certo e um varredor a cada 500 ms processa qualquer resposta vencida (inclusive após reinício). Aplicar a resposta é um `UPDATE ... WHERE status = 'pending'`: se o evento foi cancelado antes, o ingresso já está `cancelled`/`refunded` e a resposta tardia não muda nada (R11). `GATEWAY_DELAY_SCALE` acelera os atrasos só nos testes; o `compose.yaml` não o define.

**Como a avaliação foi isolada do implementador.** Cada feature foi avaliada por um **subagente novo, de contexto vazio** (Claude Code, modelo `claude-opus-5-5`), lançado pelo orquestrador só com o caminho de um checkout congelado no commit avaliado (`git worktree` destacado), o ID da feature e o protocolo ([`docs/evaluation-protocol.md`](docs/evaluation-protocol.md)). O avaliador não tem acesso à conversa do implementador, não altera código e exercita cada item do `contract.md` por comando (curl, `node --test`, `docker`), registrando evidências. O relatório é commitado em commit próprio e nunca editado; reprovação gera correção e um relatório novo.

## Estrutura

```
src/            server.js (registro das features) · http.js · views.js · db.js · ids.js
                auth.js + seed.js (F01) · events.js (F02) · tickets.js + gateway.js (F03)
                partner-api.js (F04) · checkin.js (F05) · cancel.js (F06) · panel.js (F07)
test/           f01..f07.test.js + helpers.js
scripts/        up.sh · down.sh · gates.sh · evaluator-flow.js
docs/           prd.md · evaluation-protocol.md · features/F0X-*/{spec,plan,contract}.md + reports/
```
