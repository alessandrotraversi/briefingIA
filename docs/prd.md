# PRD — Catraca (MVP)

> Origem: brief da fundadora (regras R01–R13, gateway simulado e contrato fixo da API de parceiros).
> Este PRD é a fonte de verdade da divisão em features. Specs, planos e contratos de cada feature ficam em `docs/features/<ID>-*/`.

## 1. Visão

A Catraca vende ingressos para eventos pequenos (shows em bar, workshops, meetups). O MVP precisa que as regras valham **quando as features se encontram**: compra × lotação × gateway × cancelamento × check-in × painel × API de parceiros.

## 2. Personas

| Persona | Como entra | O que faz |
|---|---|---|
| Visitante | sem login | vê a vitrine |
| Participante | cria conta (nome, e-mail, senha) | entra, sai, compra (1 ingresso por compra), vê "Meus ingressos" |
| Organizador | conta vinda da seed | cria, edita, publica, cancela, faz check-in e vê o painel dos **próprios** eventos |
| Parceiro | `X-Api-Key` | lista eventos à venda, compra e consulta ingressos pela API |

## 3. Glossário de status do ingresso

| Rótulo (UI) | Valor (API) | Quando |
|---|---|---|
| pendente | `pending` | compra criada, aguardando gateway |
| confirmado | `confirmed` | gateway aprovou |
| recusado | `declined` | gateway recusou |
| cancelado | `cancelled` | estava pendente quando o evento foi cancelado |
| estornado | `refunded` | estava confirmado quando o evento foi cancelado |

Check-in não é status: é o campo `checkedIn`.

## 4. Regras (resumo rastreável)

| ID | Resumo |
|---|---|
| R01 | Evento: nome, início (data/hora), local, lotação ≥ 1, preço > 0; início no futuro ao criar e editar |
| R02 | Nasce rascunho; só publicado e não cancelado aparece na vitrine, na API e aceita compra |
| R03 | Lotação nunca < vagas ocupadas; mudança de preço só vale para compras posteriores |
| R04 | Página de gestão com URL própria: editar, publicar, cancelar, check-in, painel |
| R05 | Ocupadas = pendentes + confirmados; disponíveis = lotação − ocupadas; cancelado ⇒ 0 |
| R06 | 1 ingresso por compra, vitrine ou API; nasce pendente, ocupa vaga, resposta sem esperar o gateway |
| R07 | Sem vaga ⇒ recusa ("Ingressos esgotados" / `sold_out`); ocupadas nunca > lotação, mesmo sob concorrência |
| R08 | Gateway aprova ⇒ confirmado; recusa ⇒ recusado e vaga liberada |
| R09 | Código único por ingresso; "Meus ingressos" mostra evento, status e código |
| R10 | Check-in com mensagens em ordem: inválido → evento cancelado → não confirmado → já utilizado → liberada |
| R11 | Cancelamento irreversível de publicado; sai da vitrine/API; ≤10 s confirmados→estornados, pendentes→cancelados; resposta tardia do gateway não muda nada |
| R12 | Painel: Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita (preço vigente na compra), Estornados — vitrine + API |
| R13 | Organizador só vê/opera os próprios eventos (inclusive por URL direta); participante e visitante não acessam a área |

## 5. Features

| ID | Feature | Wave | Regras principais |
|---|---|---|---|
| F01 | Fundação: harness, banco, contas, sessão, papéis e seed | 1 | R13 (base) |
| F02 | Eventos: CRUD do organizador, publicação, vitrine, página de gestão | 2 | R01, R02, R03, R04, R13 |
| F03 | Compra e gateway simulado: ingressos, vagas, "Meus ingressos" | 3 | R05, R06, R07, R08, R09 |
| F04 | API de parceiros (contrato fixo) | 4 | R02, R05, R06, R07, R09 |
| F05 | Check-in | 4 | R10, R13 |
| F06 | Cancelamento de evento | 4 | R11, R05 |
| F07 | Painel do evento | 4 | R12, R03, R05 |

### 5.1 Provides / Consumes

| Feature | Provê (P-*) | Consome |
|---|---|---|
| F01 | **P-F01-DB** banco SQLite + migrações (`src/db.js`); **P-F01-AUTH** sessão e `req.user` (cadastro/login/logout de participante); **P-F01-GUARD** guards `requireOrganizer` / `requireParticipant` (403/redirect sem dados); **P-F01-SEED** contas A, B e participante idempotentes; **P-F01-HARNESS** `npm run up/down/gates`, layout HTML e roteador | — |
| F02 | **P-F02-EVT** modelo `events` e serviço (`getEvent`, `getOwnedEvent`, `listOnSale`, `isOnSale`); **P-F02-PAGE** página de gestão `/organizer/events/:id` com **slots** (`checkin`, `panel`, `actions`) que outras features preenchem; **P-F02-SHOW** vitrine `/` e página pública do evento `/events/:id` | P-F01-DB, P-F01-AUTH, P-F01-GUARD, P-F01-HARNESS |
| F03 | **P-F03-TKT** modelo `tickets` (status, código, preço pago, `checked_in`); **P-F03-SEATS** `seats(eventId)` = ocupadas/disponíveis (R05); **P-F03-BUY** `purchase({eventId, channel, userId?, buyerEmail, cardNumber})` atômica com erros tipados (`invalid_request`, `event_not_available`, `sold_out`); **P-F03-GW** gateway simulado assíncrono com guarda `status='pending'` | P-F01-DB, P-F01-AUTH, P-F01-GUARD, P-F02-EVT, P-F02-SHOW |
| F04 | **P-F04-API** `/api/partner/*` | P-F02-EVT, P-F03-SEATS, P-F03-BUY, P-F03-TKT |
| F05 | **P-F05-CHK** formulário/ação de check-in no slot `checkin` | P-F02-PAGE, P-F02-EVT, P-F03-TKT |
| F06 | **P-F06-CXL** ação de cancelamento no slot `actions`, transição em massa de ingressos | P-F02-PAGE, P-F02-EVT, P-F03-TKT, P-F03-GW |
| F07 | **P-F07-PNL** painel no slot `panel` | P-F02-PAGE, P-F03-TKT, P-F03-SEATS |

### 5.2 Grafo de dependências

```mermaid
graph LR
  F01 --> F02
  F01 --> F03
  F02 --> F03
  F02 --> F04
  F03 --> F04
  F02 --> F05
  F03 --> F05
  F02 --> F06
  F03 --> F06
  F02 --> F07
  F03 --> F07
```

Arestas (consumidor ← provedor): D1 F02←F01, D2 F03←F01, D3 F03←F02, D4 F04←F02, D5 F04←F03, D6 F05←F02, D7 F05←F03, D8 F06←F02, D9 F06←F03, D10 F07←F02, D11 F07←F03.

### 5.3 Waves

| Wave | Features | Execução |
|---|---|---|
| 1 | F01 | sequencial |
| 2 | F02 | sequencial |
| 3 | F03 | sequencial |
| 4 | F04, F05, F06, F07 | **paralela** — uma branch/worktree por feature, integrada à `main` por PR |

Regra de ouro do handoff: uma feature da wave N só começa quando todas as features que ela consome estão com relatório de avaliação aprovado na `main`.

## 6. Critérios de aceite

Formato: `ID — descrição (regras)`. Os critérios **CF-xx** são cross-feature (um por aresta do grafo, no mínimo).

### F01 — Fundação
- **F01-AC01** — Em clone limpo, `npm run up` deixa o produto acessível em `http://localhost:3000` com a seed carregada, sem outro passo.
- **F01-AC02** — `npm run down` encerra tudo que a subida iniciou (porta 3000 não responde, nenhum container do projeto rodando); subir de novo funciona e a seed roda de novo sem erro.
- **F01-AC03** — `npm run gates` roda testes automatizados e passa.
- **F01-AC04** — Participante cria conta (nome, e-mail, senha), entra e sai; e-mail duplicado é rejeitado.
- **F01-AC05** — A seed cria organizador A, organizador B e participante; as credenciais do README funcionam.
- **F01-AC06** — Visitante e participante que acessam `/organizer` não recebem a área de organizador (R13).
- **F01-AC07** — O modo padrão usa o gateway simulado e não exige nenhuma chave de pagamento.

### F02 — Eventos
- **F02-AC01** — Organizador cria evento com nome, início, local, lotação e preço; campos inválidos (lotação < 1, preço ≤ 0) são rejeitados (R01).
- **F02-AC02** — Início no passado é rejeitado ao criar e ao editar (R01).
- **F02-AC03** — Evento nasce rascunho e não aparece na vitrine; após publicar aparece (R02).
- **F02-AC04** — Cada evento tem página de gestão em `/organizer/events/:id` com edição e publicação (R04).
- **F02-AC05** — Aumentar lotação é aceito; reduzir abaixo das vagas ocupadas é rejeitado (R03).
- **F02-AC06** — Organizador B não vê eventos de A na lista nem pelo endereço direto (nenhum dado do evento) (R13).

### F03 — Compra e gateway
- **F03-AC01** — Compra pela vitrine nasce pendente, ocupa vaga e responde sem esperar o gateway (R05, R06).
- **F03-AC02** — Cartão final 0001 confirma em até 5 s; 0002 recusa e libera a vaga (R08).
- **F03-AC03** — Cartão sem 16 dígitos é rejeitado antes de criar ingresso (R06).
- **F03-AC04** — Sem vaga, a vitrine exibe "Ingressos esgotados" (R07).
- **F03-AC05** — Sob compras simultâneas, ocupadas nunca passam da lotação (R07).
- **F03-AC06** — "Meus ingressos" mostra evento, status (rótulo) e código único de cada ingresso do participante (R09).
- **F03-AC07** — Cada ingresso grava o preço vigente no momento da compra (R03).

### F04 — API de parceiros
- **F04-AC01** — `GET /api/partner/events` segue o contrato fixo e lista só publicados não cancelados, com `availableSeats` conforme R05 (R02, R05).
- **F04-AC02** — `POST /api/partner/events/{id}/purchases` responde 202 `{ticketId, code, status:"pending"}` (R06, R09).
- **F04-AC03** — Erros da compra na ordem: 422 `invalid_request` → 404 `event_not_available` → 409 `sold_out` (R02, R07).
- **F04-AC04** — `GET /api/partner/tickets/{id}` responde o contrato; inexistente ⇒ 404 `ticket_not_found`.
- **F04-AC05** — Sem chave ou com chave inválida, as três rotas respondem 401 `unauthorized`.
- **F04-AC06** — 30 compras simultâneas em evento de lotação 5 ⇒ exatamente 5×202 e 25×409, em duas rodadas (R07).

### F05 — Check-in
- **F05-AC01** — Mensagens exatas na ordem de R10: "Ingresso inválido para este evento", "Evento cancelado", "Ingresso não confirmado", "Ingresso já utilizado", "Entrada liberada" (R10).
- **F05-AC02** — Código de ingresso de outro evento resulta em "Ingresso inválido para este evento" (R10).
- **F05-AC03** — Organizador não faz check-in em evento de outro organizador (R13).

### F06 — Cancelamento
- **F06-AC01** — Organizador cancela evento publicado; cancelamento é irreversível (não edita, não republica) (R11).
- **F06-AC02** — Cancelado sai da vitrine e da API e não vende (R02, R11).
- **F06-AC03** — Em até 10 s confirmados ⇒ estornados, pendentes ⇒ cancelados; resposta tardia do gateway não altera (R11, R08).
- **F06-AC04** — Vagas disponíveis de evento cancelado são 0 (R05).

### F07 — Painel
- **F07-AC01** — Painel mostra Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita e Estornados conforme as definições (R12).
- **F07-AC02** — Receita soma o preço vigente de cada compra confirmada (R03, R12).

### Critérios cross-feature (um ou mais por aresta)
- **CF-01 (D1 F02←F01)** — Só a conta de organizador (sessão de F01) acessa a criação/gestão de eventos de F02; participante recebe 403 e visitante é redirecionado ao login (R13).
- **CF-02 (D2 F03←F01)** — Participante criado pelo cadastro de F01 compra e vê seus ingressos em "Meus ingressos"; visitante é mandado ao login ao tentar comprar (R06, R09).
- **CF-03 (D3 F03←F02)** — Só evento publicado e não cancelado de F02 aceita compra em F03; rascunho responde "não disponível" (R02, R06).
- **CF-04 (D3 F03←F02)** — Alteração de lotação/preço em F02 reflete em F03: aumentar lotação libera venda; preço novo vale só para compras seguintes; reduzir abaixo das ocupadas de F03 é rejeitado (R03, R05).
- **CF-05 (D4 F04←F02)** — Evento publicado em F02 aparece em `GET /api/partner/events` com `priceCents` e `startsAt` do evento; rascunho não aparece (R02).
- **CF-06 (D5 F04←F03)** — Compra pela API usa a mesma compra atômica de F03: ocupa a mesma lotação da vitrine (vitrine mostra "Ingressos esgotados" após a API esgotar) e o status evolui pelo gateway de F03 (R05, R07, R08).
- **CF-07 (D6 F05←F02)** — O check-in aparece na página de gestão de F02 e só para o dono do evento (R04, R13).
- **CF-08 (D7 F05←F03)** — O check-in lê os ingressos de F03 (vitrine e API): confirmado ⇒ liberada; pendente/recusado ⇒ não confirmado (R10).
- **CF-09 (D8 F06←F02)** — Após cancelar, F02 não permite editar nem republicar e o evento some da vitrine (R02, R11).
- **CF-10 (D9 F06←F03)** — Cancelar converte ingressos de F03 (confirmed→refunded, pending→cancelled) e a resposta tardia do gateway de F03 não altera o status (R08, R11).
- **CF-11 (D10 F07←F02)** — Painel aparece na página de gestão de F02, só para o dono (R04, R12, R13).
- **CF-12 (D11 F07←F03)** — Painel conta ingressos de F03 da vitrine e da API; Vagas disponíveis = R05 de F03; Receita usa preço gravado em F03 (R03, R05, R12).

### Critérios de integração da wave 4 (verificados na `main` pelo fluxo do avaliador)
- **IX-01** — Check-in em evento cancelado exibe "Evento cancelado" (F05 × F06) (R10, R11).
- **IX-02** — Painel de evento cancelado: Confirmados 0, Pendentes 0, Vagas 0, Receita R$ 0,00, Estornados = confirmados anteriores (F06 × F07) (R11, R12).
- **IX-03** — Compras pela API contam no painel e no check-in (F04 × F05 × F07) (R12, R10).
- **IX-04** — Evento cancelado responde 404 `event_not_available` na API (F04 × F06) (R11).

### Matriz regra → critérios

| Regra | Critérios |
|---|---|
| R01 | F02-AC01, F02-AC02 |
| R02 | F02-AC03, F04-AC01, F04-AC03, F06-AC02, CF-03, CF-05, CF-09 |
| R03 | F02-AC05, F03-AC07, F07-AC02, CF-04, CF-12 |
| R04 | F02-AC04, CF-07, CF-11 |
| R05 | F03-AC01, F04-AC01, F06-AC04, CF-04, CF-06, CF-12 |
| R06 | F03-AC01, F03-AC03, F04-AC02, CF-02, CF-03 |
| R07 | F03-AC04, F03-AC05, F04-AC03, F04-AC06, CF-06 |
| R08 | F03-AC02, F06-AC03, CF-06, CF-10 |
| R09 | F03-AC06, F04-AC02, CF-02 |
| R10 | F05-AC01, F05-AC02, CF-08, IX-01 |
| R11 | F06-AC01, F06-AC02, F06-AC03, CF-09, CF-10, IX-01, IX-04 |
| R12 | F07-AC01, F07-AC02, CF-11, CF-12, IX-02 |
| R13 | F01-AC06, F02-AC06, F05-AC03, CF-01, CF-07, CF-11 |

### Matriz critério cross-feature → contrato que o cobre

| Critério | Contrato |
|---|---|
| CF-01 | F02 |
| CF-02 | F03 |
| CF-03, CF-04 | F03 |
| CF-05, CF-06 | F04 |
| CF-07, CF-08 | F05 |
| CF-09, CF-10 | F06 |
| CF-11, CF-12 | F07 |
| IX-01 | F05 |
| IX-02 | F07 |
| IX-03 | F07 |
| IX-04 | F04 |

## 7. Requisitos não funcionais

- Sobe com um comando, só com Docker + Git + Node.js LTS na máquina; o produto roda em container.
- Zero dependências npm em runtime (Node 22+ com `node:sqlite`), para que a subida não dependa de registry de pacotes.
- Gateway simulado é o modo padrão; `GATEWAY_DELAY_SCALE` acelera os atrasos apenas em testes.

## 8. Fora de escopo

- Deploy e ambientes além do local.
- Gateway real, e-mail e notificações.
- App mobile e qualidade visual.
- Cadastro de organizador pelo produto.
- Mais de um ingresso por compra, mapa de assentos, cancelamento/transferência de ingresso pelo participante.
- Atualização em tempo real (recarregar a página basta).
- Suporte a múltiplos fusos: o produto usa `America/Sao_Paulo` (−03:00).
- Recuperação de senha, edição de perfil, paginação.
