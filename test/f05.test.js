'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, Client, ORG_A, ORG_B, localInput, waitFor } = require('./helpers');
const { checkin, MESSAGES } = require('../src/checkin');

const evForm = (o = {}) => ({ name: 'Show F05', startsAt: localInput(30), venue: 'Bar', capacity: '10', price: '50,00', ...o });
async function publishedEvent(org, o) {
  const r = await org.post('/organizer/events/new', { form: evForm(o) });
  const id = r.location.match(/evt_[a-z0-9]+/)[0];
  await org.post(`/organizer/events/${id}/publish`);
  return id;
}
let seq = 0;
async function newParticipant(base) {
  const c = new Client(base);
  const r = await c.post('/signup', { form: { name: 'P' + (++seq), email: `f05-${seq}-${Date.now()}@example.com`, password: 'segredo1' } });
  assert.equal(r.status, 302);
  return c;
}
const ticket = (s, id) => s.app.tickets.getTicket(id);
const lastTicketOf = (s, ev) => s.app.db.prepare('SELECT * FROM tickets WHERE event_id = ? ORDER BY created_at DESC, id DESC').get(ev);

// Compra pela vitrine e espera o gateway responder.
async function webTicket(s, ev, card = '4000000000000001') {
  const p = await newParticipant(s.base);
  const r = await p.post(`/events/${ev}/purchase`, { form: { cardNumber: card } });
  assert.equal(r.status, 302);
  const tk = lastTicketOf(s, ev);
  const want = card.endsWith('1') ? 'confirmed' : 'declined';
  await waitFor(() => ticket(s, tk.id).status === want);
  return ticket(s, tk.id);
}

// POST do check-in seguindo o redirect (PRG); devolve { post, page, key }.
async function doCheckin(org, ev, code) {
  const post = await org.post(`/organizer/events/${ev}/checkin`, { form: { code } });
  if (post.status !== 302) return { post };
  assert.match(post.location, new RegExp(`^/organizer/events/${ev}\\?checkin=`));
  const page = await org.get(post.location);
  const m = page.text.match(/<p class="checkin-result" data-result="([a-z_]+)">([^<]*)<\/p>/);
  return { post, page, key: m && m[1], msg: m && m[2] };
}

test('F05 check-in', async (t) => {
  const s = await startApp({ scale: 0.01 });
  t.after(() => s.stop());
  const a = new Client(s.base); await a.login(ORG_A);
  const b = new Client(s.base); await b.login(ORG_B);
  const E = await publishedEvent(a, { name: 'Evento E' });
  const OTHER = await publishedEvent(a, { name: 'Outro evento' });
  const c1 = await webTicket(s, E);
  const c2 = await webTicket(s, E, '4000000000000002');
  const c3 = await webTicket(s, OTHER);

  await t.test('formulário de check-in na página de gestão (C-F05-01, CF-07)', async () => {
    const page = await a.get(`/organizer/events/${E}`);
    assert.equal(page.status, 200);
    assert.ok(page.text.includes(`action="/organizer/events/${E}/checkin"`));
    assert.match(page.text, /name="code"/);
    assert.doesNotMatch(page.text, /checkin-result/);
  });

  await t.test('confirmado ⇒ "Entrada liberada"; repetido ⇒ "Ingresso já utilizado" (C-F05-02/03, R10)', async () => {
    const r1 = await doCheckin(a, E, c1.code);
    assert.equal(r1.key, 'ok');
    assert.equal(r1.msg, 'Entrada liberada');
    const tk = ticket(s, c1.id);
    assert.equal(tk.checked_in, 1);
    assert.ok(tk.checked_in_at);
    const r2 = await doCheckin(a, E, c1.code);
    assert.equal(r2.key, 'used');
    assert.equal(r2.msg, 'Ingresso já utilizado');
  });

  await t.test('recusado ⇒ "Ingresso não confirmado" (C-F05-04, CF-08)', async () => {
    const r = await doCheckin(a, E, c2.code);
    assert.equal(r.key, 'not_confirmed');
    assert.equal(r.msg, 'Ingresso não confirmado');
    assert.equal(ticket(s, c2.id).checked_in, 0);
  });

  await t.test('pendente ⇒ "Ingresso não confirmado" (CF-08)', async () => {
    const r = s.app.tickets.purchase({ eventId: E, channel: 'web', buyerEmail: 'pend@example.com', cardNumber: '4000000000000003' });
    assert.equal(ticket(s, r.ticket.id).status, 'pending');
    assert.equal(checkin(s.app.db, s.app.events.getEvent(E), r.ticket.code), 'not_confirmed');
    assert.equal(ticket(s, r.ticket.id).checked_in, 0);
  });

  await t.test('código inexistente ⇒ "Ingresso inválido para este evento" (C-F05-05)', async () => {
    const r = await doCheckin(a, E, 'ZZZZZZZZ');
    assert.equal(r.key, 'invalid');
    assert.equal(r.msg, 'Ingresso inválido para este evento');
    assert.equal((await doCheckin(a, E, '')).key, 'invalid');
  });

  await t.test('código de outro evento ⇒ "Ingresso inválido para este evento" (C-F05-06, F05-AC02)', async () => {
    const r = await doCheckin(a, E, c3.code);
    assert.equal(r.key, 'invalid');
    assert.equal(r.msg, 'Ingresso inválido para este evento');
    assert.equal(ticket(s, c3.id).checked_in, 0);
  });

  await t.test('código em minúsculas e com espaços é normalizado (C-F05-07)', async () => {
    const c = await webTicket(s, E);
    const r = await doCheckin(a, E, `  ${c.code.toLowerCase()}  `);
    assert.equal(r.key, 'ok');
    assert.equal(r.msg, 'Entrada liberada');
    assert.equal(ticket(s, c.id).checked_in, 1);
    assert.equal((await doCheckin(a, E, ` ${c.code.toLowerCase()}`)).key, 'used');
  });

  await t.test('ingresso do canal parceiro confirmado ⇒ "Entrada liberada" (C-F05-09, CF-08, IX-03)', async () => {
    const r = s.app.tickets.purchase({ eventId: E, channel: 'partner', buyerEmail: 'api@example.com', cardNumber: '4000000000000001' });
    assert.ok(r.ticket);
    await waitFor(() => ticket(s, r.ticket.id).status === 'confirmed');
    const out = await doCheckin(a, E, r.ticket.code);
    assert.equal(out.key, 'ok');
    assert.equal(out.msg, 'Entrada liberada');
    const tk = ticket(s, r.ticket.id);
    assert.equal(tk.channel, 'partner');
    assert.equal(tk.checked_in, 1);
  });

  await t.test('organizador B não faz check-in nem vê o evento de A (C-F05-08, F05-AC03, R13)', async () => {
    const c = await webTicket(s, E);
    const post = await b.post(`/organizer/events/${E}/checkin`, { form: { code: c.code } });
    assert.equal(post.status, 404);
    assert.doesNotMatch(post.text, /Evento E|checkin-result|Entrada liberada/);
    assert.equal(ticket(s, c.id).checked_in, 0);
    const page = await b.get(`/organizer/events/${E}?checkin=ok`);
    assert.equal(page.status, 404);
    assert.doesNotMatch(page.text, /Evento E|checkin-result|name="code"/);
    // visitante e participante também não operam
    const v = await new Client(s.base).post(`/organizer/events/${E}/checkin`, { form: { code: c.code } });
    assert.equal(v.status, 302);
    assert.match(v.location, /^\/login/);
    const p = await newParticipant(s.base);
    assert.equal((await p.post(`/organizer/events/${E}/checkin`, { form: { code: c.code } })).status, 403);
    assert.equal(ticket(s, c.id).checked_in, 0);
  });

  await t.test('evento cancelado ⇒ "Evento cancelado", campo continua disponível (IX-01, R10)', async () => {
    const E3 = await publishedEvent(a, { name: 'Evento E3' });
    const c6 = await webTicket(s, E3);
    const c7 = await webTicket(s, E3, '4000000000000002');
    const c8 = await webTicket(s, OTHER);
    // F06 é paralela: simula o cancelamento direto no banco.
    s.app.db.prepare("UPDATE events SET status='cancelled', cancelled_at=? WHERE id=?").run(new Date().toISOString(), E3);
    s.app.db.prepare("UPDATE tickets SET status='refunded' WHERE id=?").run(c6.id);
    const page = await a.get(`/organizer/events/${E3}`);
    assert.ok(page.text.includes(`action="/organizer/events/${E3}/checkin"`));
    const r = await doCheckin(a, E3, c6.code);
    assert.equal(r.key, 'cancelled');
    assert.equal(r.msg, 'Evento cancelado');
    assert.equal((await doCheckin(a, E3, c7.code)).key, 'cancelled');
    // inválido tem precedência sobre cancelado
    assert.equal((await doCheckin(a, E3, c8.code)).key, 'invalid');
    assert.equal((await doCheckin(a, E3, 'ZZZZZZZZ')).key, 'invalid');
    assert.equal(ticket(s, c6.id).checked_in, 0);
  });

  await t.test('função pura checkin: ordem de R10 e UPDATE condicional', async () => {
    const db = s.app.db;
    const ev = s.app.events.getEvent(E);
    const c = await webTicket(s, E);
    // ingresso de outro evento (id divergente) ⇒ inválido
    assert.equal(checkin(db, { ...ev, id: 'evt_nao_existe' }, c.code), 'invalid');
    assert.equal(checkin(db, ev, c.code), 'ok');
    assert.equal(checkin(db, ev, c.code), 'used');
    // ingresso já marcado e depois estornado: não confirmado precede já utilizado
    db.prepare("UPDATE tickets SET status='refunded' WHERE id=?").run(c.id);
    assert.equal(checkin(db, ev, c.code), 'not_confirmed');
    assert.deepEqual(Object.values(MESSAGES), ['Ingresso inválido para este evento', 'Evento cancelado', 'Ingresso não confirmado', 'Ingresso já utilizado', 'Entrada liberada']);
  });
});
