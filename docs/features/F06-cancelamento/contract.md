# F06 — Cancelamento: contrato

## Pré-requisitos
- Produto rodando com gateway padrão; A logado; `$KEY` do README.
- Evento E3 de A publicado (lotação 5) com T5 (cartão 0003, pendente) e T6 (cartão 0001, confirmado).

## Itens verificáveis
| ID | Verificação | Esperado |
|---|---|---|
| C-F06-01 | `GET /organizer/events/E3` | botão "Cancelar evento" presente |
| C-F06-02 | `POST /organizer/events/E3/cancel` antes de 30 s da compra de T5 | 302; página mostra "Evento cancelado" |
| C-F06-03 | `GET /` e `GET /api/partner/events` | E3 ausente nos dois |
| C-F06-04 | Compra de E3 pela API e pela vitrine | 404 `event_not_available`; vitrine 404 |
| C-F06-05 | Em até 10 s: `GET /api/partner/tickets/T6` e `/T5` | `refunded` e `cancelled` |
| C-F06-06 | Após 45 s da compra de T5: `GET /api/partner/tickets/T5` | continua `cancelled` |
| C-F06-07 | `POST /organizer/events/E3` (editar) e `/publish` | 409 "Evento cancelado não pode ser editado"; página sem formulário de edição |
| C-F06-08 | `POST /organizer/events/E3/cancel` de novo | 409 (já cancelado) |
| C-F06-09 | Como B, `POST /organizer/events/E3/cancel` em evento de A publicado | 404; evento continua publicado |
| C-F06-10 | `node --test test/f06.test.js` (inclui vagas disponíveis = 0 em cancelado) | todos passam |

## Mapeamento critério → itens
| Critério | Itens |
|---|---|
| F06-AC01 | C-F06-02, C-F06-07, C-F06-08, C-F06-09 |
| F06-AC02 | C-F06-03, C-F06-04 |
| F06-AC03 | C-F06-05, C-F06-06 |
| F06-AC04 | C-F06-10 |
| CF-09 | C-F06-03, C-F06-07 |
| CF-10 | C-F06-05, C-F06-06 |
