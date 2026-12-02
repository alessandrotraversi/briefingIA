# F06 — Cancelamento: spec

Wave 4 (paralela) · Provê: P-F06-CXL · Consome: P-F02-PAGE, P-F02-EVT, P-F03-TKT, P-F03-GW

## Decisões técnicas
- Módulo `src/cancel.js`, registrado em `src/server.js`; preenche o slot `actions` com o botão "Cancelar evento" (só para `published`) e o aviso "Evento cancelado" quando cancelado.
- **Rota** `POST /organizer/events/:id/cancel` (guard + dono). Só `published` pode ser cancelado; outro estado ⇒ 409.
- **Transação única** (`BEGIN IMMEDIATE`):
  `UPDATE events SET status='cancelled', cancelled_at=now`;
  `UPDATE tickets SET status='refunded' WHERE event_id=? AND status='confirmed'`;
  `UPDATE tickets SET status='cancelled' WHERE event_id=? AND status='pending'`.
  A transição é imediata (bem abaixo dos 10 s de R11).
- **Resposta tardia do gateway**: `applyGatewayResult` de F03 só altera `status='pending'`; como o pendente já virou `cancelled`, nada muda. Pagamentos pendentes do evento são marcados `processed_at` para não serem reprocessados.
- **Irreversível**: F02 já bloqueia edição/publicação de `cancelled` (409); F06 garante que não há rota de "reativar".
- Vitrine e API usam `listOnSale()`/`purchase()`, que já excluem `cancelled` ⇒ evento some e compra responde `event_not_available`.
