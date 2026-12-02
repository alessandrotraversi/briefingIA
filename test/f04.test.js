'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, Client, ORG_A, KEY, localInput, waitFor } = require('./helpers');

const evForm = (o = {}) => ({ name: 'Show F04', startsAt: localInput(30), venue: 'Bar', capacity: '2', price: '100,00', ...o });
async function draftEvent(org, o) {
  const r = await org.post('/organizer/events/new', { form: evForm(o) });
  return r.location.match(/evt_[a-z0-9]+/)[0];
}
async function publishedEvent(org, o) {
  const id = await draftEvent(org, o);
  await org.post(`/organizer/events/${id}/publish`);
  return id;
}
const H = { 'x-api-key': KEY };
const BUY = { buyerEmail: 't@example.com', cardNumber: '4000000000000001' };
let seq = 0;

test('F04 API de parceiros (escala rápida)', async (t) => {
  const s = await startApp({ scale: 0.01 });
  t.after(() => s.stop());
  const api = new Client(s.base);
  const a = new Client(s.base); await a.login(ORG_A);
  const buy = (ev, body = BUY, headers = H) => api.post(`/api/partner/events/${ev}/purchases`, { json: body, headers });

  await t.test('GET /events: rascunho ausente; publicado com contrato fixo de campos (F04-AC01, CF-05)', async () => {
    const ev = await draftEvent(a, { name: 'Rascunho F04' });
    let r = await api.get('/api/partner/events', { headers: H });
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /^application\/json; charset=utf-8/);
    assert.ok(Array.isArray(r.json));
    assert.ok(!r.json.some((e) => e.id === ev));
    await a.post(`/organizer/events/${ev}/publish`);
    r = await api.get('/api/partner/events', { headers: H });
    const e = r.json.find((x) => x.id === ev);
    assert.ok(e);
    assert.deepEqual(Object.keys(e).sort(), ['availableSeats', 'id', 'name', 'priceCents', 'startsAt']);
    assert.equal(e.name, 'Rascunho F04');
    assert.equal(e.priceCents, 10000);
    assert.equal(e.availableSeats, 2);
    assert.match(e.startsAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/);
    assert.equal(e.startsAt.slice(0, 16), evForm().startsAt);
    for (const x of r.json) assert.deepEqual(Object.keys(x).sort(), ['availableSeats', 'id', 'name', 'priceCents', 'startsAt']);
    // cancelado não aparece
    s.app.db.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").run(ev);
    r = await api.get('/api/partner/events', { headers: H });
    assert.ok(!r.json.some((x) => x.id === ev));
  });

  await t.test('401 nas 3 rotas sem chave e com chave errada, antes de qualquer validação (F04-AC05)', async () => {
    const ev = await publishedEvent(a);
    const calls = [
      (h) => api.get('/api/partner/events', { headers: h }),
      (h) => api.post(`/api/partner/events/${ev}/purchases`, { json: 'não é json', headers: h }),
      (h) => api.post('/api/partner/events/evt_inexistente/purchases', { json: BUY, headers: h }),
      (h) => api.get('/api/partner/tickets/tkt_nao_existe', { headers: h }),
      (h) => api.get('/api/partner/rota-desconhecida', { headers: h }),
      (h) => api.req('DELETE', '/api/partner/events', { headers: h }),
    ];
    for (const h of [{}, { 'x-api-key': 'errada' }, { 'x-api-key': KEY + 'x' }, { 'x-api-key': '' }]) {
      for (const c of calls) {
        const r = await c(h);
        assert.equal(r.status, 401, JSON.stringify(h));
        assert.deepEqual(r.json, { error: 'unauthorized' });
      }
    }
    assert.equal(s.app.seats(ev).occupied, 0);
  });

  await t.test('rota desconhecida com chave válida ⇒ 404 not_found', async () => {
    for (const p of ['/api/partner', '/api/partner/', '/api/partner/xyz', '/api/partner/events/x/y']) {
      const r = await api.get(p, { headers: H });
      assert.equal(r.status, 404, p);
      assert.deepEqual(r.json, { error: 'not_found' });
    }
  });

  await t.test('compra 202 pending e consulta confirmada (F04-AC02, F04-AC04, CF-06)', async () => {
    const ev = await publishedEvent(a);
    const r = await buy(ev);
    assert.equal(r.status, 202);
    assert.deepEqual(Object.keys(r.json).sort(), ['code', 'status', 'ticketId']);
    assert.equal(r.json.status, 'pending');
    assert.match(r.json.ticketId, /^tkt_/);
    const row = s.app.tickets.getTicket(r.json.ticketId);
    assert.equal(row.channel, 'partner');
    assert.equal(row.user_id, null);
    assert.equal(row.buyer_email, 't@example.com');
    const t1 = await api.get(`/api/partner/tickets/${r.json.ticketId}`, { headers: H });
    assert.equal(t1.status, 200);
    assert.deepEqual(t1.json, { ticketId: r.json.ticketId, code: r.json.code, eventId: ev, status: 'pending', checkedIn: false });
    const done = await waitFor(async () => {
      const x = await api.get(`/api/partner/tickets/${r.json.ticketId}`, { headers: H });
      return x.json.status === 'confirmed' && x;
    });
    assert.deepEqual(done.json, { ticketId: r.json.ticketId, code: r.json.code, eventId: ev, status: 'confirmed', checkedIn: false });
  });

  await t.test('recusa (0002): vaga ocupada enquanto pendente e liberada depois (CF-06)', async () => {
    const ev = await publishedEvent(a);
    const avail = async () => (await api.get('/api/partner/events', { headers: H })).json.find((e) => e.id === ev).availableSeats;
    assert.equal(await avail(), 2);
    const r = await buy(ev, { ...BUY, cardNumber: '4000000000000002' });
    assert.equal(r.status, 202);
    assert.equal(await avail(), 1);
    await waitFor(async () => (await api.get(`/api/partner/tickets/${r.json.ticketId}`, { headers: H })).json.status === 'declined');
    assert.equal(await avail(), 2);
  });

  await t.test('ordem de erros 422 → 404 → 409 (F04-AC03)', async () => {
    const draft = await draftEvent(a);
    const cancelled = await publishedEvent(a);
    s.app.db.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").run(cancelled);
    const full = await publishedEvent(a, { capacity: '1' });
    assert.equal((await buy(full)).status, 202);

    const invalid = [{ ...BUY, cardNumber: '123' }, { cardNumber: BUY.cardNumber }, { ...BUY, buyerEmail: 'x' },
      { ...BUY, cardNumber: 4000000000000001 }, { buyerEmail: BUY.buyerEmail }, [], null, 'texto'];
    for (const ev of ['evt_inexistente', draft, cancelled, full]) {
      for (const body of invalid) {
        const r = await buy(ev, body);
        assert.equal(r.status, 422, `${ev} ${JSON.stringify(body)}`);
        assert.deepEqual(r.json, { error: 'invalid_request' });
      }
      // corpo não-JSON (com e sem content-type JSON)
      const raw = await api.req('POST', `/api/partner/events/${ev}/purchases`, { headers: { ...H, 'content-type': 'application/json' } });
      assert.equal(raw.status, 422);
      const bad = await fetch(`${s.base}/api/partner/events/${ev}/purchases`, { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: '{oops' });
      assert.equal(bad.status, 422);
      assert.deepEqual(await bad.json(), { error: 'invalid_request' });
      const form = await api.post(`/api/partner/events/${ev}/purchases`, { form: BUY, headers: H });
      assert.equal(form.status, 422);
    }
    for (const ev of ['evt_inexistente', draft, cancelled]) {
      const r = await buy(ev);
      assert.equal(r.status, 404, ev);
      assert.deepEqual(r.json, { error: 'event_not_available' });
    }
    const so = await buy(full);
    assert.equal(so.status, 409);
    assert.deepEqual(so.json, { error: 'sold_out' });
    assert.equal(s.app.seats(full).occupied, 1);
  });

  await t.test('ticket inexistente ⇒ 404 ticket_not_found (F04-AC04)', async () => {
    const r = await api.get('/api/partner/tickets/tkt_nao_existe', { headers: H });
    assert.equal(r.status, 404);
    assert.deepEqual(r.json, { error: 'ticket_not_found' });
  });

  await t.test('consulta de ingresso comprado pela vitrine e vitrine esgotada pela API (F04-AC04, CF-06)', async () => {
    const ev = await publishedEvent(a);
    const p = new Client(s.base);
    await p.post('/signup', { form: { name: 'P4', email: `p4-${++seq}-${Date.now()}@example.com`, password: 'segredo1' } });
    const w = await p.post(`/events/${ev}/purchase`, { form: { cardNumber: '4000000000000001' } });
    assert.equal(w.status, 302);
    const tid = new URL(w.location, s.base).searchParams.get('new');
    const mine = await p.get('/my-tickets');
    const r = await api.get(`/api/partner/tickets/${tid}`, { headers: H });
    assert.equal(r.status, 200);
    assert.equal(r.json.eventId, ev);
    assert.equal(typeof r.json.checkedIn, 'boolean');
    assert.ok(mine.text.includes(`<code>${r.json.code}</code>`));
    // a API esgota a última vaga; a vitrine mostra "Ingressos esgotados"
    assert.equal((await buy(ev)).status, 202);
    const page = await p.get(`/events/${ev}`);
    assert.match(page.text, /Ingressos esgotados/);
  });

  await t.test('30 compras HTTP simultâneas em 2 eventos de lotação 5 ⇒ 5×202 + 25×409 (F04-AC06, R07)', async () => {
    for (let round = 0; round < 2; round++) {
      const ev = await publishedEvent(a, { capacity: '5', name: `Concorrência ${round}` });
      const rs = await Promise.all(Array.from({ length: 30 }, (_, i) =>
        fetch(`${s.base}/api/partner/events/${ev}/purchases`, {
          method: 'POST', headers: { ...H, 'content-type': 'application/json' },
          body: JSON.stringify({ buyerEmail: `c${round}-${i}@example.com`, cardNumber: '4000000000000001' }),
        }).then(async (x) => ({ status: x.status, body: await x.json() }))));
      const count = (st) => rs.filter((x) => x.status === st).length;
      assert.equal(count(202), 5, `rodada ${round}`);
      assert.equal(count(409), 25, `rodada ${round}`);
      assert.ok(rs.filter((x) => x.status === 409).every((x) => x.body.error === 'sold_out'));
      assert.equal(s.app.seats(ev).occupied, 5);
      assert.equal(s.app.db.prepare('SELECT COUNT(*) n FROM tickets WHERE event_id = ?').get(ev).n, 5);
    }
  });
});
