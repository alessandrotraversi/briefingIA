# F07 — Painel: spec

Wave 4 (paralela) · Provê: P-F07-PNL · Consome: P-F02-PAGE, P-F03-TKT, P-F03-SEATS

## Decisões técnicas
- Módulo `src/panel.js`, registrado em `src/server.js`; preenche o slot `panel` da página de gestão.
- **Uma consulta** sobre `tickets` do evento (vitrine e API, sem filtro de canal):
  - Confirmados = `COUNT(status='confirmed')` (inclui check-in feito);
  - Pendentes = `COUNT(status='pending')`;
  - Check-ins = `COUNT(status='confirmed' AND checked_in=1)`;
  - Vagas disponíveis = `seats(eventId).available` de F03 (R05, zero se cancelado);
  - Receita = `SUM(price_cents) WHERE status='confirmed'` (preço gravado na compra);
  - Estornados = `COUNT(status='refunded')`.
- Renderização: `<dl class="panel">` com `<dt>` rótulo e `<dd data-metric="confirmed|pending|checkins|available|revenue|refunded">`; receita formatada `R$ 350,00`.
- Função pura `panelStats(app, eventId)` exportada para testes.
