# F04 — API de parceiros: spec

Wave 4 (paralela) · Provê: P-F04-API · Consome: P-F02-EVT, P-F03-SEATS, P-F03-BUY, P-F03-TKT

## Decisões técnicas
- Módulo `src/partner-api.js`, registrado em `src/server.js`.
- **Autenticação**: toda rota sob `/api/partner/` exige `X-Api-Key` igual a `PARTNER_API_KEY` (padrão `catraca-parceiro-dev-key`, documentada no README). Comparação com `crypto.timingSafeEqual`. Falha ⇒ 401 `{"error":"unauthorized"}`, antes de qualquer outra validação, inclusive em rotas inexistentes sob o prefixo.
- **GET /api/partner/events** ⇒ 200 array `{id, name, startsAt, priceCents, availableSeats}` de `listOnSale()`; `startsAt` ISO com `-03:00`; `availableSeats` de `seats()`.
- **POST /api/partner/events/{eventId}/purchases** — ordem de erros: corpo inválido (JSON inválido, `buyerEmail` ausente/mal formado, `cardNumber` não string de 16 dígitos) ⇒ 422 `invalid_request`; evento inexistente/rascunho/cancelado ⇒ 404 `event_not_available`; sem vaga ⇒ 409 `sold_out`. Sucesso ⇒ 202 `{ticketId, code, status:"pending"}`. Usa exatamente `purchase()` de F03 com `channel='partner'` e `userId=null`.
- **GET /api/partner/tickets/{ticketId}** ⇒ 200 `{ticketId, code, eventId, status, checkedIn}` para ingressos de qualquer canal; inexistente ⇒ 404 `ticket_not_found`.
- Rota desconhecida com chave válida ⇒ 404 `{"error":"not_found"}`.
- Respostas sempre `Content-Type: application/json; charset=utf-8`.
