'use strict';
// F02 — eventos: CRUD do organizador, publicação, vitrine e página de gestão com slots.
const { html, redirect } = require('./http');
const { layout, esc, money, dateBR, inputLocal, parseLocalDateTime, EVENT_STATUS_LABELS } = require('./views');
const { requireOrganizer } = require('./auth');
const { newId, now } = require('./ids');
const { tx } = require('./db');

// ---------- serviço (P-F02-EVT) ----------
const getEvent = (db, id) => db.prepare('SELECT * FROM events WHERE id = ?').get(id) || null;
function getOwnedEvent(db, id, organizerId) {
  const ev = getEvent(db, id);
  return ev && ev.organizer_id === organizerId ? ev : null;
}
const isOnSale = (ev) => !!ev && ev.status === 'published';
const listOnSale = (db) => db.prepare("SELECT * FROM events WHERE status = 'published' ORDER BY starts_at, id").all();
const listByOrganizer = (db, orgId) => db.prepare('SELECT * FROM events WHERE organizer_id = ? ORDER BY starts_at, id').all(orgId);

function parseMoneyToCents(input) {
  const s = String(input ?? '').trim().replace(/^R\$\s*/i, '');
  if (!/^\d{1,9}([.,]\d{1,2})?$/.test(s)) return null;
  const [i, d = ''] = s.replace(',', '.').split('.');
  return Number(i) * 100 + Number((d + '00').slice(0, 2));
}

// Valida o formulário (R01). Retorna { values, error }.
function parseEventForm(form) {
  const name = String(form.name || '').trim();
  const venue = String(form.venue || '').trim();
  const startsAt = parseLocalDateTime(form.startsAt);
  const capRaw = String(form.capacity ?? '').trim();
  const capacity = /^\d+$/.test(capRaw) ? Number(capRaw) : NaN;
  const priceCents = parseMoneyToCents(form.price);
  const values = { name, venue, startsAt, capacity: capRaw, price: String(form.price ?? '').trim(), startsAtRaw: String(form.startsAt || '') };
  if (!name) return { values, error: 'Informe o nome do evento.' };
  if (!startsAt) return { values, error: 'Informe a data e hora de início.' };
  if (new Date(startsAt).getTime() <= Date.now()) return { values, error: 'A data de início precisa estar no futuro.' };
  if (!venue) return { values, error: 'Informe o local.' };
  if (!Number.isInteger(capacity) || capacity < 1) return { values, error: 'Lotação deve ser um número inteiro maior ou igual a 1.' };
  if (priceCents === null || priceCents <= 0) return { values, error: 'Preço deve ser maior que zero (em reais, ex.: 100,00).' };
  return { values: { ...values, capacity, priceCents }, error: null };
}

// ---------- views ----------
function eventForm(action, v, submit) {
  return `<form method="post" action="${esc(action)}">
<label>Nome <input name="name" required value="${esc(v.name)}"></label>
<label>Início (horário de Brasília) <input name="startsAt" type="datetime-local" required value="${esc(v.startsAtRaw)}"></label>
<label>Local <input name="venue" required value="${esc(v.venue)}"></label>
<label>Lotação <input name="capacity" type="number" min="1" step="1" required value="${esc(v.capacity)}"></label>
<label>Preço (R$) <input name="price" required value="${esc(v.price)}" placeholder="100,00"></label>
<button type="submit">${esc(submit)}</button></form>`;
}
const priceInput = (cents) => (cents / 100).toFixed(2).replace('.', ',');

function managePage(app, req, ev, { error = '', notice = '', values } = {}) {
  const ctx = { app, req, event: ev };
  const slot = (name) => app.slots[name].map((fn) => fn(ctx)).join('\n');
  const seats = app.seats(ev.id);
  const v = values || { name: ev.name, venue: ev.venue, startsAtRaw: inputLocal(ev.starts_at), capacity: String(ev.capacity), price: priceInput(ev.price_cents) };
  const editable = ev.status !== 'cancelled';
  const body = `<p><a href="/organizer">← Meus eventos</a></p>
<h1>${esc(ev.name)}</h1>
<p>Status: <strong data-event-status="${esc(ev.status)}">${esc(EVENT_STATUS_LABELS[ev.status])}</strong> ·
${esc(dateBR(ev.starts_at))} · ${esc(ev.venue)} · Lotação ${ev.capacity} · ${esc(money(ev.price_cents))} · Vagas ocupadas ${seats.occupied}</p>
${error ? `<p class="error">${esc(error)}</p>` : ''}${notice ? `<p class="notice">${esc(notice)}</p>` : ''}
<section><h2>Ações</h2>
${ev.status === 'draft' ? `<form method="post" action="/organizer/events/${esc(ev.id)}/publish"><button type="submit">Publicar</button></form>` : ''}
${slot('actions')}
</section>
${editable ? `<section><h2>Editar evento</h2>${eventForm(`/organizer/events/${ev.id}`, v, 'Salvar alterações')}</section>` : '<section><h2>Editar evento</h2><p>Evento cancelado não pode ser editado.</p></section>'}
<section><h2>Painel</h2>${slot('panel')}</section>
<section><h2>Check-in</h2>${slot('checkin')}</section>`;
  return layout(req, ev.name, body);
}

function notFound(req, res) {
  html(res, 404, layout(req, 'Evento não encontrado', '<h1>Evento não encontrado</h1>'));
}

// ---------- rotas ----------
function register(app) {
  const { router, db } = app;
  app.events = { getEvent: (id) => getEvent(db, id), getOwnedEvent: (id, org) => getOwnedEvent(db, id, org), listOnSale: () => listOnSale(db), isOnSale };
  app.renderManagePage = (req, ev, opts) => managePage(app, req, ev, opts);
  app.notFoundEvent = notFound;

  // Carrega evento do organizador logado ou responde (guard/404 sem dados). R13.
  app.ownedEventOr404 = (req, res) => {
    if (!requireOrganizer(req, res)) return null;
    const ev = getOwnedEvent(db, req.params.id, req.user.id);
    if (!ev) { notFound(req, res); return null; }
    return ev;
  };

  // Vitrine (P-F02-SHOW)
  router.get('/', (req, res) => {
    const rows = listOnSale(db).map((ev) => {
      const s = app.seats(ev.id);
      return `<tr><td><a href="/events/${esc(ev.id)}">${esc(ev.name)}</a></td><td>${esc(dateBR(ev.starts_at))}</td><td>${esc(ev.venue)}</td><td>${esc(money(ev.price_cents))}</td><td>${s.available > 0 ? `${s.available} vaga(s)` : '<span class="soldout">Ingressos esgotados</span>'}</td></tr>`;
    }).join('');
    html(res, 200, layout(req, 'Vitrine', `<h1>Eventos à venda</h1>${rows
      ? `<table><thead><tr><th>Evento</th><th>Início</th><th>Local</th><th>Preço</th><th>Disponibilidade</th></tr></thead><tbody>${rows}</tbody></table>`
      : '<p>Nenhum evento à venda no momento.</p>'}`));
  });

  router.get('/events/:id', (req, res) => {
    const ev = getEvent(db, req.params.id);
    if (!isOnSale(ev)) return notFound(req, res);
    const ctx = { app, req, event: ev, flash: req.query.get('msg') };
    const buy = app.slots.buy.map((fn) => fn(ctx)).join('\n');
    html(res, 200, layout(req, ev.name, `<h1>${esc(ev.name)}</h1>
<p>${esc(dateBR(ev.starts_at))} · ${esc(ev.venue)} · ${esc(money(ev.price_cents))}</p>${buy}`));
  });

  // Área do organizador
  router.get('/organizer', (req, res) => {
    if (!requireOrganizer(req, res)) return;
    const rows = listByOrganizer(db, req.user.id).map((ev) => `<tr><td><a href="/organizer/events/${esc(ev.id)}">${esc(ev.name)}</a></td><td>${esc(dateBR(ev.starts_at))}</td><td>${esc(EVENT_STATUS_LABELS[ev.status])}</td></tr>`).join('');
    html(res, 200, layout(req, 'Meus eventos', `<h1>Meus eventos</h1><p><a href="/organizer/events/new">+ Novo evento</a></p>
${rows ? `<table><thead><tr><th>Evento</th><th>Início</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>` : '<p>Você ainda não criou eventos.</p>'}`));
  });

  const newPage = (req, error = '', values = {}) => layout(req, 'Novo evento', `<h1>Novo evento</h1>${error ? `<p class="error">${esc(error)}</p>` : ''}${eventForm('/organizer/events/new', values, 'Criar rascunho')}`);
  router.get('/organizer/events/new', (req, res) => {
    if (!requireOrganizer(req, res)) return;
    html(res, 200, newPage(req));
  });
  router.post('/organizer/events/new', (req, res) => {
    if (!requireOrganizer(req, res)) return;
    const { values, error } = parseEventForm(req.body.form);
    if (error) return html(res, 422, newPage(req, error, values));
    const id = newId('evt'); const t = now();
    db.prepare(`INSERT INTO events (id, organizer_id, name, starts_at, venue, capacity, price_cents, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`).run(id, req.user.id, values.name, values.startsAt, values.venue, values.capacity, values.priceCents, t, t);
    redirect(res, `/organizer/events/${id}?msg=created`);
  });

  const NOTICES = { created: 'Evento criado como rascunho.', saved: 'Alterações salvas.', published: 'Evento publicado.', cancelled: 'Evento cancelado.' };
  router.get('/organizer/events/:id', (req, res) => {
    const ev = app.ownedEventOr404(req, res); if (!ev) return;
    html(res, 200, managePage(app, req, ev, { notice: NOTICES[req.query.get('msg')] || '' }));
  });

  router.post('/organizer/events/:id', (req, res) => {
    const ev = app.ownedEventOr404(req, res); if (!ev) return;
    if (ev.status === 'cancelled') return html(res, 409, managePage(app, req, ev, { error: 'Evento cancelado não pode ser editado.' }));
    const { values, error } = parseEventForm(req.body.form);
    if (error) return html(res, 422, managePage(app, req, ev, { error, values }));
    try {
      tx(db, () => {
        const cur = getEvent(db, ev.id);
        if (cur.status === 'cancelled') throw Object.assign(new Error('Evento cancelado não pode ser editado.'), { status: 409 });
        const occ = app.seats(ev.id).occupied; // R03: lotação nunca < ocupadas
        if (values.capacity < occ) throw Object.assign(new Error(`A lotação não pode ser menor que as vagas ocupadas (${occ}).`), { status: 422 });
        db.prepare('UPDATE events SET name=?, starts_at=?, venue=?, capacity=?, price_cents=?, updated_at=? WHERE id=?')
          .run(values.name, values.startsAt, values.venue, values.capacity, values.priceCents, now(), ev.id);
      });
    } catch (e) {
      const status = e.status || (/capacity/.test(e.message) ? 422 : 500);
      const msg = /capacity_below_occupied/.test(e.message) ? `A lotação não pode ser menor que as vagas ocupadas (${app.seats(ev.id).occupied}).` : e.message;
      return html(res, status, managePage(app, req, getEvent(db, ev.id), { error: msg, values }));
    }
    redirect(res, `/organizer/events/${ev.id}?msg=saved`);
  });

  router.post('/organizer/events/:id/publish', (req, res) => {
    const ev = app.ownedEventOr404(req, res); if (!ev) return;
    if (ev.status === 'cancelled') return html(res, 409, managePage(app, req, ev, { error: 'Evento cancelado não pode ser editado nem republicado.' }));
    if (ev.status === 'draft') db.prepare("UPDATE events SET status='published', updated_at=? WHERE id=? AND status='draft'").run(now(), ev.id);
    redirect(res, `/organizer/events/${ev.id}?msg=published`);
  });
}

module.exports = { register, getEvent, getOwnedEvent, listOnSale, isOnSale, parseEventForm, parseMoneyToCents };
