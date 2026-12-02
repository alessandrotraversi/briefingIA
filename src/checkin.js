'use strict';
// F05 — check-in na página de gestão do evento (R10, R13).
const { redirect } = require('./http');
const { esc } = require('./views');
const { now } = require('./ids');

// Mensagens exatas de R10, na ordem de avaliação.
const MESSAGES = {
  invalid: 'Ingresso inválido para este evento',
  cancelled: 'Evento cancelado',
  not_confirmed: 'Ingresso não confirmado',
  used: 'Ingresso já utilizado',
  ok: 'Entrada liberada',
};

const normalizeCode = (code) => String(code ?? '').trim().toUpperCase();

// Função pura de domínio (P-F05-CHK): devolve a chave do resultado. Primeira condição verdadeira vence.
function checkin(db, event, code) {
  const c = normalizeCode(code);
  const ticket = c ? db.prepare('SELECT * FROM tickets WHERE code = ?').get(c) : null;
  if (!ticket || ticket.event_id !== event.id) return 'invalid';
  const cur = db.prepare('SELECT status FROM events WHERE id = ?').get(event.id);
  if ((cur ? cur.status : event.status) === 'cancelled') return 'cancelled';
  if (ticket.status !== 'confirmed') return 'not_confirmed';
  if (ticket.checked_in) return 'used';
  const r = db.prepare("UPDATE tickets SET checked_in = 1, checked_in_at = ?, updated_at = ? WHERE id = ? AND checked_in = 0 AND status = 'confirmed'")
    .run(now(), now(), ticket.id);
  return r.changes > 0 ? 'ok' : 'used'; // corrida: outra entrada marcou antes
}

function renderSlot({ req, event }) {
  const key = req.query && req.query.get('checkin');
  const result = key && MESSAGES[key] ? `<p class="checkin-result" data-result="${esc(key)}">${esc(MESSAGES[key])}</p>` : '';
  return `${result}
<form method="post" action="/organizer/events/${esc(event.id)}/checkin">
<label>Código do ingresso <input name="code" required autocomplete="off" autocapitalize="characters" placeholder="ABCD2345"></label>
<button type="submit">Registrar entrada</button></form>`;
}

function register(app) {
  const { router, db } = app;
  app.checkin = { checkin: (event, code) => checkin(db, event, code), MESSAGES };
  app.slots.checkin.push(renderSlot);

  router.post('/organizer/events/:id/checkin', (req, res) => {
    const ev = app.ownedEventOr404(req, res); if (!ev) return; // R13: guard + dono, senão 404 sem dados
    const key = checkin(db, ev, req.body.form.code);
    redirect(res, `/organizer/events/${encodeURIComponent(ev.id)}?checkin=${key}`);
  });
}

module.exports = { register, checkin, normalizeCode, MESSAGES };
