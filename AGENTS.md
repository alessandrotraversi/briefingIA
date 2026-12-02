# AGENTS.md — porta de entrada dos agentes

Você está no repositório da **Catraca** (venda de ingressos). Leia este arquivo inteiro antes de mexer em qualquer coisa.

## Comandos
| Ação | Comando | Observação |
|---|---|---|
| Subir tudo (build + seed) | `npm run up` | Docker Compose, espera o healthcheck; produto em http://localhost:3000 |
| Derrubar tudo | `npm run down` | remove containers e rede (`-- --volumes` apaga os dados) |
| Gates | `npm run gates` | Node ≥ 22.13, sintaxe, `docker compose config`, `node --test` |
| Rodar sem Docker | `npm run dev` | mesmo código; dados em `./data` |
| Seed manual | `npm run seed` | idempotente |
| Fluxo do avaliador (automático) | `BASE=http://localhost:3000 npm run flow` | executa os passos 2–16 do brief com tempos reais (~3 min) |

Testes usam `GATEWAY_DELAY_SCALE` reduzido; **nunca** defina essa variável no `compose.yaml` (o modo padrão do avaliador usa os atrasos reais).

## Regras do projeto
1. **Zero dependências npm.** Só módulos nativos do Node (`node:http`, `node:sqlite`, `node:crypto`, `node:test`).
2. **Spec antes de código.** Toda mudança de comportamento começa no PRD (`docs/prd.md`) e na spec/contrato da feature.
3. **Rastreabilidade.** Todo critério cita regras R01–R13; todo critério de feature é mapeado a itens do contrato.
4. **Quem implementa não avalia.** A avaliação é feita por um agente com contexto vazio, contra o `contract.md`, gerando um relatório **novo** em `docs/features/<F>/reports/`. Relatórios commitados nunca são editados.
5. **Estado.** Ao concluir/avaliar uma feature, atualize `project-state.json` (status + caminho do relatório mais recente).
6. **Concorrência (R07).** Toda escrita que depende de contagem usa `tx(db, fn)` (`BEGIN IMMEDIATE`) sem `await` dentro; triggers no banco são a última barreira.
7. **Gateway.** A resposta do gateway só altera ingresso com `status='pending'`.
8. **Acesso (R13).** Rotas do organizador usam `requireOrganizer` + `getOwnedEvent`; evento de outro organizador ⇒ 404 sem dados.
9. **Gates verdes antes de qualquer PR.** Uma feature por branch; PR para `main`.

## Mapa dos artefatos
| Artefato | Caminho |
|---|---|
| PRD (features, provides/consumes, grafo, waves, critérios, fora de escopo) | `docs/prd.md` |
| Spec, plano, contrato e relatórios por feature | `docs/features/F0X-*/{spec,plan,contract}.md`, `docs/features/F0X-*/reports/` |
| Estado do projeto | `project-state.json` |
| Código | `src/` (um módulo por feature, registrados em `src/server.js`) |
| Testes | `test/f0X.test.js` |
| Harness | `package.json`, `compose.yaml`, `Dockerfile`, `scripts/` |
| Protocolo do avaliador | `docs/evaluation-protocol.md` |

## Módulos por feature
F01 `auth.js`, `seed.js`, `db.js`, `http.js`, `views.js`, `server.js` · F02 `events.js` · F03 `tickets.js`, `gateway.js` · F04 `partner-api.js` · F05 `checkin.js` · F06 `cancel.js` · F07 `panel.js`
