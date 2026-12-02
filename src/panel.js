'use strict';
// F07 — painel do evento (P-F07-PNL): preenche o slot "panel" da página de gestão (F02).
// Conta ingressos de todos os canais (vitrine e API) numa única consulta (R12, CF-12).
const { esc, money } = require('./views');

// Números do painel; revenue em centavos (preço gravado em cada compra — R03).
function panelStats(app, eventId) {
  const row = app.db.prepare(`SELECT
      COALESCE(SUM(status = 'confirmed'), 0) AS confirmed,
      COALESCE(SUM(status = 'pending'), 0) AS pending,
      COALESCE(SUM(status = 'confirmed' AND checked_in = 1), 0) AS checkins,
      COALESCE(SUM(CASE WHEN status = 'confirmed' THEN price_cents ELSE 0 END), 0) AS revenue,
      COALESCE(SUM(status = 'refunded'), 0) AS refunded
    FROM tickets WHERE event_id = ?`).get(eventId);
  return {
    confirmed: Number(row.confirmed),
    pending: Number(row.pending),
    checkins: Number(row.checkins),
    available: app.seats(eventId).available, // R05 (F03): zero se cancelado
    revenue: Number(row.revenue),
    refunded: Number(row.refunded),
  };
}

const METRICS = [
  ['confirmed', 'Confirmados'],
  ['pending', 'Pendentes'],
  ['checkins', 'Check-ins'],
  ['available', 'Vagas disponíveis'],
  ['revenue', 'Receita'],
  ['refunded', 'Estornados'],
];

function renderPanel(stats) {
  const items = METRICS.map(([key, label]) => {
    const value = key === 'revenue' ? money(stats[key]) : String(stats[key]);
    return `<dt>${esc(label)}</dt><dd data-metric="${key}">${esc(value)}</dd>`;
  }).join('\n');
  return `<dl class="panel">\n${items}\n</dl>`;
}

function register(app) {
  // A página de gestão só é renderizada para o dono (requireOrganizer + getOwnedEvent em F02, R13).
  app.slots.panel.push(({ app: a, event }) => renderPanel(panelStats(a || app, event.id)));
  app.panelStats = (eventId) => panelStats(app, eventId);
}

module.exports = { register, panelStats, renderPanel };
