# F05 — Check-in: contrato

## Pré-requisitos
- Produto rodando; A logado; evento E de A publicado com ingressos: C1 confirmado (vitrine), C2 pendente ou recusado, C3 confirmado de outro evento.

## Itens verificáveis
| ID | Verificação | Esperado |
|---|---|---|
| C-F05-01 | `GET /organizer/events/E` como A | formulário de check-in presente na página de gestão |
| C-F05-02 | `POST /organizer/events/E/checkin code=C1` (seguir redirect) | "Entrada liberada" |
| C-F05-03 | Repetir C1 | "Ingresso já utilizado" |
| C-F05-04 | C2 (pendente ou recusado) | "Ingresso não confirmado" |
| C-F05-05 | `ZZZZZZZZ` | "Ingresso inválido para este evento" |
| C-F05-06 | C3 (de outro evento) | "Ingresso inválido para este evento" |
| C-F05-07 | Código em minúsculas/espaços de C confirmado | normalizado; mensagem conforme estado |
| C-F05-08 | Como B, `POST /organizer/events/E/checkin` e `GET` da página | 404 sem dados; ingresso não marcado |
| C-F05-09 | Ingresso comprado pela API, confirmado ⇒ check-in; consultar pela API | "Entrada liberada"; `checkedIn:true` |
| C-F05-10 | (pós-merge, na `main`) cancelar E3 e fazer check-in de C6 confirmado→estornado | "Evento cancelado" |
| C-F05-11 | `node --test test/f05.test.js` | todos passam |

## Mapeamento critério → itens
| Critério | Itens |
|---|---|
| F05-AC01 | C-F05-02, C-F05-03, C-F05-04, C-F05-05, C-F05-10, C-F05-11 |
| F05-AC02 | C-F05-06 |
| F05-AC03 | C-F05-08 |
| CF-07 | C-F05-01, C-F05-08 |
| CF-08 | C-F05-02, C-F05-04, C-F05-09 |
| IX-01 | C-F05-10 |
