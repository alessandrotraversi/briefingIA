'use strict';
// F03 — compra, vagas (R05), gateway assíncrono (R06/R08), "Meus ingressos" (R09) e garantia de lotação (R07).
const { html, redirect } = require('./http');
const { layout, esc, money, dateBR, STATUS_LABELS } = require('./views');
const { requireParticipant, EMAIL_RE } = require('./auth');
const { newId, newCode, now } = require('./ids');
const { tx } = require('./db');
const gateway = require('./gateway');

function seats(db, eventId) {
  const ev = db.prepare('SELECT capacity, status FROM events WHERE id = ?').get(eventId);
  if (!ev) return { occupied: 0, available: 0 };
  const { n } = db.prepare("SELECT COUNT(*) n FROM tickets WHERE event_id = ? AND status IN ('pending','confirmed')").get(eventId);
  return { occupied: n, available: ev.status === 'cancelled' ? 0 : Math.max(0, ev.capacity - n) };
}

const getTicket = (db, id) => db.prepare('SELECT * FROM tickets WHERE id = ?').get(id) || null;
const getTicketByCode = (db, code) => db.prepare('SELECT * FROM tickets WHERE code = ?').get(code) || null;

class PurchaseError extends Error { constructor(code) { super(code); this.code = code; } }

// Compra atômica de UM ingresso (P-F03-BUY). Síncrona de ponta a ponta: não há await
// entre ler a contagem e inserir, e BEGIN IMMEDIATE segura o lock de escrita do SQLite.
function purchase(app, { eventId, channel, userId = null, buyerEmail, cardNumber }) {
  const { db } = app;
  if (typeof buyerEmail !== 'string' || !EMAIL_RE.test(buyerEmail.trim()) || !gateway.isValidCard(cardNumber)) {
    return { error: 'invalid_request' };
  }
  let result;
  try {
    result = tx(db, () => {
      const ev = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
      if (!ev || ev.status !== 'published') throw new PurchaseError('event_not_available');
      const { n } = db.prepare("SELECT COUNT(*) n FROM tickets WHERE event_id = ? AND status IN ('pending','confirmed')").get(eventId);
      if (n >= ev.capacity) throw new PurchaseError('sold_out');
      const t = now();
      const ticket = { id: newId('tkt'), code: newCode(), event_id: ev.id, status: 'pending', price_cents: ev.price_cents };
      for (let i = 0; getTicketByCode(db, ticket.code); i++) { if (i > 5) throw new Error('code collision'); ticket.code = newCode(); }
      db.prepare(`INSERT INTO tickets (id, code, event_id, user_id, buyer_email, channel, status, price_cents, checked_in, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, 0, ?, ?)`).run(ticket.id, ticket.code, ev.id, userId, buyerEmail.trim().toLowerCase(), channel, ev.price_cents, t, t);
      const sim = gateway.simulate(cardNumber, app.config.gatewayDelayScale);
      const payment = { id: newId('pay'), dueAt: Date.now() + sim.delayMs, delayMs: sim.delayMs };
      db.prepare('INSERT INTO payments (id, ticket_id, card_last4, outcome, due_at) VALUES (?, ?, ?, ?, ?)')
        .run(payment.id, ticket.id, cardNumber.slice(-4), sim.outcome, payment.dueAt);
      return { ticket, payment };
    });
  } catch (e) {
    if (e instanceof PurchaseError) return { error: e.code };
    if (/sold_out/.test(e.message)) return { error: 'sold_out' }; // trigger do banco
    throw e;
  }
  scheduleGateway(app, result.payment.id, result.payment.delayMs); // resposta sem esperar o gateway
  return { ticket: result.ticket };
}

// Aplica a resposta do gateway. Só altera ingresso ainda pendente (R08/R11).
function applyGatewayResult(app, paymentId) {
  const { db } = app;
  return tx(db, () => {
    const p = db.prepare('SELECT * FROM payments WHERE id = ? AND processed_at IS NULL').get(paymentId);
    if (!p) return false;
    db.prepare('UPDATE payments SET processed_at = ? WHERE id = ?').run(now(), p.id);
    const status = p.outcome === 'approve' ? 'confirmed' : 'declined';
    return db.prepare("UPDATE tickets SET status = ?, updated_at = ? WHERE id = ? AND status = 'pending'").run(status, now(), p.ticket_id).changes > 0;
  });
}

function scheduleGateway(app, paymentId, delayMs) {
  const h = setTimeout(() => { app.gwTimers.delete(h); safeApply(app, paymentId); }, delayMs);
  app.gwTimers.add(h);
}
function safeApply(app, paymentId) {
  try { applyGatewayResult(app, paymentId); } catch (e) { console.error('[gateway]', e.message); }
}
// Varredor: processa respostas vencidas (ex.: após reinício do processo).
function sweep(app) {
  const due = app.db.prepare('SELECT id FROM payments WHERE processed_at IS NULL AND due_at <= ?').all(Date.now());
  for (const p of due) safeApply(app, p.id);
}

const ERR_WEB = {
  invalid_request: [422, 'Número do cartão deve ter 16 dígitos.'],
  event_not_available: [404, 'Evento não disponível.'],
  sold_out: [409, 'Ingressos esgotados'],
};

function register(app) {
  const { router, db } = app;
  app.seats = (eventId) => seats(db, eventId);
  app.tickets = {
    purchase: (args) => purchase(app, args),
    getTicket: (id) => getTicket(db, id),
    getTicketByCode: (code) => getTicketByCode(db, code),
    applyGatewayResult: (pid) => applyGatewayResult(app, pid),
  };
  app.gwTimers = new Set();
  const sweeper = setInterval(() => sweep(app), 500);
  sweep(app);
  app.onClose.push(() => { clearInterval(sweeper); for (const h of app.gwTimers) clearTimeout(h); app.gwTimers.clear(); });

  // Slot "buy" da página pública do evento
  app.slots.buy.push(({ req, event, flash }) => {
    const s = seats(db, event.id);
    if (s.available <= 0) return '<p class="soldout" data-soldout="1">Ingressos esgotados</p>';
    const msg = flash ? `<p class="error">${esc(flash)}</p>` : '';
    if (!req.user) return `${msg}<p>${s.available} vaga(s) disponível(is). <a href="/login?next=/events/${esc(event.id)}">Entre</a> ou <a href="/signup">crie sua conta</a> para comprar.</p>`;
    if (req.user.role !== 'participant') return `<p>${s.available} vaga(s) disponível(is). Apenas participantes compram ingressos.</p>`;
    return `${msg}<p>${s.available} vaga(s) disponível(is).</p>
<form method="post" action="/events/${esc(event.id)}/purchase">
<label>Número do cartão (16 dígitos) <input name="cardNumber" inputmode="numeric" pattern="\\d{16}" required placeholder="4000000000000001"></label>
<button type="submit">Comprar 1 ingresso</button></form>`;
  });

  router.post('/events/:id/purchase', (req, res) => {
    if (!requireParticipant(req, res)) return;
    const cardNumber = String(req.body.form.cardNumber || '').replace(/\s+/g, '');
    const r = purchase(app, { eventId: req.params.id, channel: 'web', userId: req.user.id, buyerEmail: req.user.email, cardNumber });
    if (r.error) {
      const [status, msg] = ERR_WEB[r.error];
      const ev = app.events.getEvent(req.params.id);
      if (!ev || r.error === 'event_not_available') return html(res, status, layout(req, 'Evento não disponível', `<h1>Evento não disponível</h1><p class="error">${esc(msg)}</p>`));
      const body = r.error === 'sold_out'
        ? '<p class="soldout" data-soldout="1">Ingressos esgotados</p>'
        : app.slots.buy.map((fn) => fn({ app, req, event: ev, flash: msg })).join('');
      return html(res, status, layout(req, ev.name, `<h1>${esc(ev.name)}</h1><p>${esc(dateBR(ev.starts_at))} · ${esc(ev.venue)} · ${esc(money(ev.price_cents))}</p>${body}`));
    }
    redirect(res, `/my-tickets?new=${r.ticket.id}`);
  });

  // Conteúdo de "Meus ingressos" (rota e guard vêm de F01).
  app.renderMyTickets = (req, res) => {
    const rows = db.prepare(`SELECT t.*, e.name AS event_name, e.starts_at FROM tickets t JOIN events e ON e.id = t.event_id
      WHERE t.user_id = ? ORDER BY t.created_at DESC, t.id`).all(req.user.id).map((t) => `<tr data-ticket="${esc(t.id)}">
<td>${esc(t.event_name)}</td><td>${esc(dateBR(t.starts_at))}</td><td data-status="${esc(t.status)}">${esc(STATUS_LABELS[t.status])}</td>
<td><code>${esc(t.code)}</code></td><td>${esc(money(t.price_cents))}</td><td>${t.checked_in ? 'check-in realizado' : ''}</td></tr>`).join('');
    html(res, 200, layout(req, 'Meus ingressos', `<h1>Meus ingressos</h1>
${req.query.get('new') ? '<p class="notice">Compra registrada. O status atualiza quando o pagamento responder — recarregue a página.</p>' : ''}
${rows ? `<table><thead><tr><th>Evento</th><th>Início</th><th>Status</th><th>Código</th><th>Valor</th><th>Check-in</th></tr></thead><tbody>${rows}</tbody></table>` : '<p>Você ainda não comprou ingressos.</p>'}`));
  };
}

module.exports = { register, seats, purchase, applyGatewayResult, getTicket, getTicketByCode };
