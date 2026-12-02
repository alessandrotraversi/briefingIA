'use strict';
// F06 — cancelamento de evento (R11, R05): ação no slot "actions" e transição em massa dos ingressos.
const { html, redirect } = require('./http');
const { esc } = require('./views');
const { now } = require('./ids');
const { tx } = require('./db');

// Cancela um evento publicado em UMA transação (BEGIN IMMEDIATE, sem await dentro).
// Retorna { ok: true, refunded, cancelled, payments } ou { error: 'not_found' | 'not_published' }.
function cancelEvent(db, eventId) {
  return tx(db, () => {
    const ev = db.prepare('SELECT id, status FROM events WHERE id = ?').get(eventId);
    if (!ev) return { error: 'not_found' };
    if (ev.status !== 'published') return { error: 'not_published' };
    const t = now();
    db.prepare("UPDATE events SET status = 'cancelled', cancelled_at = ?, updated_at = ? WHERE id = ? AND status = 'published'").run(t, t, ev.id);
    const refunded = db.prepare("UPDATE tickets SET status = 'refunded', updated_at = ? WHERE event_id = ? AND status = 'confirmed'").run(t, ev.id).changes;
    const cancelled = db.prepare("UPDATE tickets SET status = 'cancelled', updated_at = ? WHERE event_id = ? AND status = 'pending'").run(t, ev.id).changes;
    // Respostas do gateway ainda não aplicadas não devem ser reprocessadas (R08/R11).
    const payments = db.prepare(`UPDATE payments SET processed_at = ? WHERE processed_at IS NULL
      AND ticket_id IN (SELECT id FROM tickets WHERE event_id = ?)`).run(t, ev.id).changes;
    return { ok: true, refunded: Number(refunded), cancelled: Number(cancelled), payments: Number(payments) };
  });
}

const ERRORS = {
  not_published: (ev) => (ev.status === 'cancelled' ? 'Evento já está cancelado.' : 'Só eventos publicados podem ser cancelados.'),
};

function register(app) {
  const { router, db } = app;
  app.cancelEvent = (eventId) => cancelEvent(db, eventId);

  // Slot "actions" da página de gestão (P-F02-PAGE).
  app.slots.actions.push(({ event }) => {
    if (event.status === 'published') {
      return `<form method="post" action="/organizer/events/${esc(event.id)}/cancel">
<button type="submit" class="danger">Cancelar evento</button></form>`;
    }
    if (event.status === 'cancelled') return '<p class="error" data-cancelled="1">Evento cancelado</p>';
    return '';
  });

  router.post('/organizer/events/:id/cancel', (req, res) => {
    const ev = app.ownedEventOr404(req, res); if (!ev) return;
    const r = cancelEvent(db, ev.id);
    if (r.error) {
      const cur = app.events.getEvent(ev.id) || ev;
      const msg = (ERRORS[r.error] || (() => 'Evento não pode ser cancelado.'))(cur);
      return html(res, 409, app.renderManagePage(req, cur, { error: msg }));
    }
    redirect(res, `/organizer/events/${ev.id}?msg=cancelled`);
  });
}

module.exports = { register, cancelEvent };
