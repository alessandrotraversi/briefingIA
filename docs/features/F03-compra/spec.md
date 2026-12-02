# F03 — Compra e gateway simulado: spec

Wave 3 · Provê: P-F03-TKT, P-F03-SEATS, P-F03-BUY, P-F03-GW · Consome: P-F01-DB, P-F01-AUTH, P-F01-GUARD, P-F02-EVT, P-F02-SHOW

## Decisões técnicas
- **Tabelas**
  - `tickets(id 'tkt_'+8, code UNIQUE 8 chars [A-HJ-NP-Z2-9], event_id, user_id NULL, buyer_email, channel CHECK IN ('web','partner'), status CHECK IN ('pending','confirmed','declined','cancelled','refunded'), price_cents, checked_in 0/1, checked_in_at, created_at, updated_at)`.
  - `payments(id, ticket_id UNIQUE, card_last4, outcome CHECK IN ('approve','decline'), due_at INTEGER ms, processed_at NULL)` — fila (outbox) das respostas do gateway.
- **Vagas (R05)**: `seats(eventId) = { occupied: COUNT(status IN pending,confirmed), available: cancelled ? 0 : max(0, capacity − occupied) }`. Substitui o provedor `app.seats` de F02.
- **Compra atômica (R06/R07)**: `purchase({eventId, channel, userId, buyerEmail, cardNumber})`:
  1. valida (`invalid_request`): e-mail válido e cartão com exatamente 16 dígitos;
  2. dentro de `BEGIN IMMEDIATE`: lê evento (`event_not_available` se inexistente, rascunho ou cancelado), conta ocupadas, se `occupied >= capacity` ⇒ `sold_out`; senão insere ticket `pending` com `price_cents` vigente e a linha de `payments`; `COMMIT`.
  3. agenda o processamento e retorna imediatamente (não espera o gateway).
- **Garantia de R07 sob concorrência**: (a) o processo Node é único e `node:sqlite` é síncrono — a seção ler-contar-inserir não tem `await`, logo não intercala com outra requisição; (b) `BEGIN IMMEDIATE` pega o lock de escrita do SQLite antes da leitura, o que vale mesmo com vários processos; (c) trigger `tickets_capacity_guard` (`BEFORE INSERT` e `BEFORE UPDATE OF status` para pending/confirmed) aborta se a contagem passar da lotação; (d) trigger `events_capacity_guard` impede `UPDATE capacity` abaixo das ocupadas. Prova: teste com 30 requisições HTTP simultâneas repetido em 5 eventos novos e o passo 15 do fluxo.
- **Gateway simulado (`src/gateway.js`)**: final 0001 aprova 2–4,5 s; 0002 recusa 2–4,5 s; 0003 aprova 30–40 s; 0004 recusa 30–40 s; outro recusa 2–4,5 s. `GATEWAY_DELAY_SCALE` (padrão 1) multiplica os atrasos — só testes o alteram.
- **Resposta assíncrona**: na compra grava-se `payments.due_at`; um `setTimeout` (e um varredor a cada 500 ms, que também recupera pendências após reinício) chama `applyGatewayResult`: em transação, marca `processed_at` e faz `UPDATE tickets SET status=? WHERE id=? AND status='pending'`. O guarda `status='pending'` garante que respostas tardias não mudem ingressos cancelados/estornados (R11).
- **Web**: slot `buy` da página pública: se `available == 0` mostra "Ingressos esgotados" no lugar do formulário; visitante vê link de login; participante vê campo do cartão. `POST /events/:id/purchase` (participante) ⇒ 302 `/my-tickets`; `sold_out` ⇒ 409 com "Ingressos esgotados"; cartão inválido ⇒ 422 "Número do cartão deve ter 16 dígitos".
- **Meus ingressos (R09)**: `GET /my-tickets` lista evento, rótulo do status, código e "check-in realizado" quando aplicável.
