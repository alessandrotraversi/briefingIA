# F02 — Eventos: spec

Wave 2 · Provê: P-F02-EVT, P-F02-PAGE, P-F02-SHOW · Consome: P-F01-DB, P-F01-AUTH, P-F01-GUARD, P-F01-HARNESS

## Decisões técnicas
- **Tabela** `events(id TEXT 'evt_' + 8 chars, organizer_id, name, starts_at TEXT ISO UTC, venue, capacity INTEGER CHECK>=1, price_cents INTEGER CHECK>0, status CHECK IN ('draft','published','cancelled'), created_at, updated_at, cancelled_at)`.
- **Fuso**: formulário usa `datetime-local`, interpretado como `America/Sao_Paulo` (−03:00). A API exibe `startsAt` com offset `-03:00`.
- **Preço**: entrada em reais (`100`, `100,00` ou `100.00`) convertida para centavos inteiros.
- **Validação (R01)**: nome e local obrigatórios; lotação inteiro ≥ 1; preço > 0; início > agora (criação e edição). Erros ⇒ 422 com a mensagem no formulário.
- **Lotação (R03)**: na edição, se `capacity < occupied(eventId)` ⇒ 422 "A lotação não pode ser menor que as vagas ocupadas (N)". Enquanto F03 não existir, `occupied` vem de um provedor plugável (`app.seats`) que retorna 0; F03 o substitui. Reforço no banco: trigger `events_capacity_guard` (criado por F03).
- **Preço (R03)**: o preço vive no evento; cada ingresso grava o preço pago (F03), então mudar o preço não altera compras antigas.
- **Serviço** (`src/events.js`): `getEvent(id)`, `getOwnedEvent(id, organizerId)` (null se não for dono), `listOnSale()` (published e não cancelado, ordem por início), `isOnSale(ev)`.
- **Rotas do organizador** (guard `requireOrganizer`): `GET /organizer` (lista só os próprios), `GET/POST /organizer/events/new`, `GET /organizer/events/:id` (página de gestão, R04), `POST /organizer/events/:id` (editar), `POST /organizer/events/:id/publish`.
- **Evento de outro organizador**: `getOwnedEvent` retorna null ⇒ 404 "Evento não encontrado" sem nenhum dado (R13).
- **Slots da página de gestão**: `app.slots = { actions: [], checkin: [], panel: [] }`; cada item é `fn({app, req, event}) => html`. F02 renderiza na ordem: dados/edição, `actions`, `panel`, `checkin`.
- **Edição bloqueada**: evento `cancelled` não mostra formulário e `POST` de edição/publicação responde 409 "Evento cancelado não pode ser editado".
- **Vitrine**: `GET /` lista `listOnSale()`; `GET /events/:id` mostra detalhes se `isOnSale`, senão 404. A área de compra da página pública é um slot `app.slots.buy` preenchido por F03.
