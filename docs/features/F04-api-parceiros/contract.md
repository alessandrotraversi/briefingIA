# F04 — API de parceiros: contrato

## Pré-requisitos
- Produto rodando; `$API=http://localhost:3000`; `$KEY=catraca-parceiro-dev-key`.
- Organizador A logado por `curl` para criar/publicar eventos (F02).

## Itens verificáveis
| ID | Verificação | Esperado |
|---|---|---|
| C-F04-01 | Criar rascunho (lotação 2, R$ 100,00) → `curl -H "X-Api-Key: $KEY" $API/api/partner/events` | evento ausente |
| C-F04-02 | Publicar → listar | objeto com exatamente `id,name,startsAt,priceCents,availableSeats`; `priceCents=10000`, `availableSeats=2`, `startsAt` termina em `-03:00` |
| C-F04-03 | `POST .../purchases` `{"buyerEmail":"t@example.com","cardNumber":"4000000000000001"}` | 202 `{ticketId,code,status:"pending"}` |
| C-F04-04 | `GET /api/partner/tickets/{ticketId}` após ~5 s | 200 `{ticketId,code,eventId,status:"confirmed",checkedIn:false}` |
| C-F04-05 | Compra com `cardNumber:"123"`; sem `buyerEmail`; `buyerEmail:"x"`; corpo não-JSON — inclusive em evento inexistente | 422 `{"error":"invalid_request"}` |
| C-F04-06 | Compra válida em id inexistente, em rascunho e em cancelado | 404 `{"error":"event_not_available"}` |
| C-F04-07 | Compra válida em evento sem vaga | 409 `{"error":"sold_out"}` |
| C-F04-08 | `GET /api/partner/tickets/tkt_nao_existe` | 404 `{"error":"ticket_not_found"}` |
| C-F04-09 | As 3 rotas sem header e com `X-Api-Key: errada` | 401 `{"error":"unauthorized"}` (6 chamadas) |
| C-F04-10 | Passo 15 do fluxo: `seq 30 \| xargs -P 30 ...` em evento novo de lotação 5, duas vezes | `5 202` e `25 409` nas duas |
| C-F04-11 | Esgotar evento pela API e abrir `/events/:id` na vitrine como participante | "Ingressos esgotados" |
| C-F04-12 | Comprar pela API com 0002 e consultar após 5 s; `availableSeats` antes/depois | `declined`; vaga ocupada enquanto pendente e liberada depois |
| C-F04-13 | `GET /api/partner/tickets/{id}` de um ingresso comprado pela vitrine | 200 com o mesmo `code` mostrado em "Meus ingressos" |
| C-F04-14 | `node --test test/f04.test.js` | todos passam |
| C-F04-15 | (pós-merge, na `main`) cancelar evento e comprar pela API | 404 `event_not_available` |

## Mapeamento critério → itens
| Critério | Itens |
|---|---|
| F04-AC01 | C-F04-01, C-F04-02 |
| F04-AC02 | C-F04-03 |
| F04-AC03 | C-F04-05, C-F04-06, C-F04-07 |
| F04-AC04 | C-F04-04, C-F04-08, C-F04-13 |
| F04-AC05 | C-F04-09 |
| F04-AC06 | C-F04-10, C-F04-14 |
| CF-05 | C-F04-01, C-F04-02 |
| CF-06 | C-F04-11, C-F04-12, C-F04-13 |
| IX-04 | C-F04-15 |
