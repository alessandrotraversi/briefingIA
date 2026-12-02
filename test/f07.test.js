'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, Client, ORG_A, ORG_B, localInput, waitFor } = require('./helpers');
const { panelStats } = require('../src/panel');

const evForm = (o = {}) => ({ name: 'Show F07', startsAt: localInput(30), venue: 'Bar', capacity: '2', price: '100,00', ...o });
async function publishedEvent(org, o) {
  const r = await org.post('/organizer/events/new', { form: evForm(o) });
  const id = r.location.match(/evt_[a-z0-9]+/)[0];
  await org.post(`/organizer/events/${id}/publish`);
  return id;
}
let seq = 0;
async function newParticipant(base) {
  const c = new Client(base);
  const r = await c.post('/signup', { form: { name: 'P' + (++seq), email: `f07-p${seq}-${Date.now()}@example.com`, password: 'segredo1' } });
  assert.equal(r.status, 302);
  return c;
}
async function buyWeb(base, ev, card = '4000000000000001') {
  const p = await newParticipant(base);
  const r = await p.post(`/events/${ev}/purchase`, { form: { cardNumber: card } });
  assert.equal(r.status, 302);
}
function buyPartner(s, ev, card = '4000000000000001') {
  const r = s.app.tickets.purchase({ eventId: ev, channel: 'partner', buyerEmail: `api${++seq}@example.com`, cardNumber: card });
  assert.ok(r.ticket, JSON.stringify(r));
  return r.ticket;
}
// Lê o painel da página de gestão pelos atributos data-metric.
async function readPanel(org, ev) {
  const r = await org.get(`/organizer/events/${ev}`);
  assert.equal(r.status, 200);
  const m = {};
  for (const [, k, v] of r.text.matchAll(/<dd data-metric="([a-z]+)">([^<]*)<\/dd>/g)) m[k] = v;
  return m;
}
const ticketsOf = (s, ev) => s.app.db.prepare('SELECT * FROM tickets WHERE event_id = ?').all(ev);
const noPending = (s, ev) => ticketsOf(s, ev).every((t) => t.status !== 'pending');

test('F07 painel do evento (escala rápida)', async (t) => {
  const s = await startApp({ scale: 0.01 });
  t.after(() => s.stop());
  const a = new Client(s.base); await a.login(ORG_A);
  const b = new Client(s.base); await b.login(ORG_B);

  await t.test('painel na página de gestão com os 6 rótulos na ordem (F07-AC01, CF-11)', async () => {
    const ev = await publishedEvent(a);
    const r = await a.get(`/organizer/events/${ev}`);
    assert.equal(r.status, 200);
    const dl = r.text.match(/<dl class="panel">([\s\S]*?)<\/dl>/);
    assert.ok(dl, 'sem <dl class="panel">');
    const labels = [...dl[1].matchAll(/<dt>([^<]*)<\/dt>/g)].map((x) => x[1]);
    assert.deepEqual(labels, ['Confirmados', 'Pendentes', 'Check-ins', 'Vagas disponíveis', 'Receita', 'Estornados']);
    const keys = [...dl[1].matchAll(/data-metric="([a-z]+)"/g)].map((x) => x[1]);
    assert.deepEqual(keys, ['confirmed', 'pending', 'checkins', 'available', 'revenue', 'refunded']);
    assert.deepEqual(await readPanel(a, ev), { confirmed: '0', pending: '0', checkins: '0', available: '2', revenue: 'R$ 0,00', refunded: '0' });
  });

  await t.test('compras da vitrine e da API contam; recusado não conta (F07-AC01, CF-12, R05, R12)', async () => {
    const ev = await publishedEvent(a);
    await buyWeb(s.base, ev, '4000000000000001');
    buyPartner(s, ev, '4000000000000002');
    const now = await readPanel(a, ev);
    assert.equal(Number(now.confirmed) + Number(now.pending), 2);
    assert.equal(now.available, '0');
    await waitFor(() => noPending(s, ev));
    assert.deepEqual(await readPanel(a, ev), { confirmed: '1', pending: '0', checkins: '0', available: '1', revenue: 'R$ 100,00', refunded: '0' });
  });

  await t.test('receita usa o preço gravado em cada compra; check-in e estorno (F07-AC02, R03, IX-02, IX-03)', async () => {
    const ev = await publishedEvent(a);
    await buyWeb(s.base, ev);
    buyPartner(s, ev);
    await waitFor(() => noPending(s, ev));
    let p = await readPanel(a, ev);
    assert.equal(p.confirmed, '2');
    assert.equal(p.revenue, 'R$ 200,00');
    assert.equal(p.available, '0');

    // Edição: lotação 3, preço R$ 150,00 (vale só para compras seguintes)
    const page = await a.get(`/organizer/events/${ev}`);
    const startsAt = page.text.match(/name="startsAt"[^>]*value="([^"]+)"/)[1];
    const e = await a.post(`/organizer/events/${ev}`, { form: evForm({ startsAt, capacity: '3', price: '150,00' }) });
    assert.equal(e.status, 302);
    assert.equal((await readPanel(a, ev)).available, '1');
    await buyWeb(s.base, ev);
    await waitFor(() => noPending(s, ev));
    assert.deepEqual(await readPanel(a, ev), { confirmed: '3', pending: '0', checkins: '0', available: '0', revenue: 'R$ 350,00', refunded: '0' });
    assert.deepEqual(panelStats(s.app, ev), { confirmed: 3, pending: 0, checkins: 0, available: 0, revenue: 35000, refunded: 0 });

    // Check-in simulado (F05 é paralela): confirmado continua confirmado
    const [first] = ticketsOf(s, ev).filter((x) => x.status === 'confirmed');
    s.app.db.prepare('UPDATE tickets SET checked_in = 1 WHERE id = ?').run(first.id);
    p = await readPanel(a, ev);
    assert.equal(p.checkins, '1');
    assert.equal(p.confirmed, '3');

    // Cancelamento/estorno simulado (F06 é paralela)
    s.app.db.prepare("UPDATE tickets SET status = 'refunded' WHERE event_id = ? AND status = 'confirmed'").run(ev);
    s.app.db.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").run(ev);
    assert.deepEqual(await readPanel(a, ev), { confirmed: '0', pending: '0', checkins: '0', available: '0', revenue: 'R$ 0,00', refunded: '3' });
  });

  await t.test('organizador B não vê o painel de A: 404 sem números (CF-11, R13)', async () => {
    const ev = await publishedEvent(a);
    await buyWeb(s.base, ev);
    const r = await b.get(`/organizer/events/${ev}`);
    assert.equal(r.status, 404);
    assert.doesNotMatch(r.text, /data-metric|class="panel"|Confirmados|Receita/);
    const anon = await new Client(s.base).get(`/organizer/events/${ev}`);
    assert.doesNotMatch(anon.text, /data-metric/);
  });
});
