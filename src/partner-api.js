'use strict';
// F04 — API de parceiros (/api/partner/*), contrato fixo (P-F04-API).
// Autenticação por X-Api-Key (timing-safe) antes de qualquer outra validação, inclusive em
// rotas inexistentes sob o prefixo (catch-all registrado por último dentro deste módulo).
const crypto = require('node:crypto');
const { json } = require('./http');
const { isoLocal } = require('./views');

const PREFIX = '/api/partner';
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();

// Compara via SHA-256 (tamanho fixo) para que timingSafeEqual não vaze o comprimento da chave.
function validKey(app, provided) {
  if (typeof provided !== 'string' || provided === '') return false;
  return crypto.timingSafeEqual(sha(provided), sha(app.config.partnerApiKey));
}

// Envolve um handler: 401 sem chave válida, antes de qualquer outra validação.
function guarded(app, handler) {
  return async (req, res) => {
    if (!validKey(app, req.headers['x-api-key'])) return json(res, 401, { error: 'unauthorized' });
    return handler(req, res);
  };
}

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function register(app) {
  const { router } = app;

  router.get(`${PREFIX}/events`, guarded(app, (req, res) => {
    const list = app.events.listOnSale().map((ev) => ({
      id: ev.id,
      name: ev.name,
      startsAt: isoLocal(ev.starts_at),
      priceCents: ev.price_cents,
      availableSeats: app.seats(ev.id).available,
    }));
    json(res, 200, list);
  }));

  router.post(`${PREFIX}/events/:eventId/purchases`, guarded(app, (req, res) => {
    const body = req.body || {};
    if (body.jsonError || !isPlainObject(body.json)) return json(res, 422, { error: 'invalid_request' });
    const { buyerEmail, cardNumber } = body.json;
    // purchase() valida o corpo (422) antes do evento (404) e da lotação (409), nessa ordem.
    const r = app.tickets.purchase({ eventId: req.params.eventId, channel: 'partner', userId: null, buyerEmail, cardNumber });
    if (r.error) {
      const status = { invalid_request: 422, event_not_available: 404, sold_out: 409 }[r.error] || 500;
      return json(res, status, { error: r.error });
    }
    json(res, 202, { ticketId: r.ticket.id, code: r.ticket.code, status: 'pending' });
  }));

  router.get(`${PREFIX}/tickets/:ticketId`, guarded(app, (req, res) => {
    const t = app.tickets.getTicket(req.params.ticketId);
    if (!t) return json(res, 404, { error: 'ticket_not_found' });
    json(res, 200, { ticketId: t.id, code: t.code, eventId: t.event_id, status: t.status, checkedIn: Boolean(t.checked_in) });
  }));

  // Catch-all do prefixo: chave primeiro (401), depois 404 not_found.
  const notFound = guarded(app, (req, res) => json(res, 404, { error: 'not_found' }));
  for (const m of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']) router.add(m, `${PREFIX}(?:/.*)?`, notFound);
}

module.exports = { register, validKey };
