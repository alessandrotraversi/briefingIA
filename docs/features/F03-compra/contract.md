# F03 — Compra e gateway: contrato

## Pré-requisitos
- Produto rodando com gateway no modo padrão (`GATEWAY_DELAY_SCALE` não definido) para C-F03-02..04; testes automatizados usam escala reduzida.
- Evento publicado por A (F02) com lotação conhecida; participante criado via `/signup`.

## Itens verificáveis
| ID | Verificação | Esperado |
|---|---|---|
| C-F03-01 | Participante novo `POST /events/:id/purchase card=4000000000000001` e logo `GET /my-tickets` | 302 em < 1 s; ingresso "pendente" com código de 8 caracteres |
| C-F03-02 | Recarregar `/my-tickets` após 5 s | "confirmado" |
| C-F03-03 | Compra com 4000000000000002 em evento de lotação 1 → vitrine mostra esgotado enquanto pendente → após 5 s | "Ingressos esgotados" durante o pendente; depois "recusado" e evento volta a ter 1 vaga |
| C-F03-04 | Compra com `card=123` | 422 "Número do cartão deve ter 16 dígitos"; nenhum ingresso criado |
| C-F03-05 | Esgotar evento e abrir `/events/:id` e tentar `POST` de compra | página sem formulário, com "Ingressos esgotados"; POST ⇒ 409 "Ingressos esgotados" |
| C-F03-06 | Visitante `POST /events/:id/purchase` | 302 `/login` |
| C-F03-07 | Compra em evento rascunho via `POST /events/:id/purchase` | 404 "Evento não disponível" |
| C-F03-08 | Comprar, mudar preço do evento (F02), comprar de novo; `SELECT price_cents FROM tickets` (ou teste) | preços diferentes gravados por ingresso |
| C-F03-09 | Com 2 compras pendentes, editar lotação para 1 (F02); depois para 3 | 422 "vagas ocupadas (2)"; 302 e venda liberada |
| C-F03-10 | `node --test test/f03.test.js` (inclui 30 compras simultâneas em 5 eventos de lotação 5 ⇒ 5 sucessos cada; e resposta tardia do gateway não altera ingresso não pendente) | todos passam |

## Mapeamento critério → itens
| Critério | Itens |
|---|---|
| F03-AC01 | C-F03-01 |
| F03-AC02 | C-F03-02, C-F03-03 |
| F03-AC03 | C-F03-04 |
| F03-AC04 | C-F03-05 |
| F03-AC05 | C-F03-10 |
| F03-AC06 | C-F03-01, C-F03-02 |
| F03-AC07 | C-F03-08 |
| CF-02 | C-F03-01, C-F03-06 |
| CF-03 | C-F03-07 |
| CF-04 | C-F03-08, C-F03-09 |
