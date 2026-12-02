'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, Client, ORG_A, localInput, waitFor } = require('./helpers');
const gateway = require('../src/gateway');

const evForm = (o = {}) => ({ name: 'Show F03', startsAt: localInput(30), venue: 'Bar', capacity: '2', price: '100,00', ...o });
async function publishedEvent(org, o) {
  const r = await org.post('/organizer/events/new', { form: evForm(o) });
  const id = r.location.match(/evt_[a-z0-9]+/)[0];
  await org.post(`/organizer/events/${id}/publish`);
  return id;
}
let seq = 0;
async function newParticipant(base) {
  const c = new Client(base);
  const r = await c.post('/signup', { form: { name: 'P' + (++seq), email: `p${seq}-${Date.now()}@example.com`, password: 'segredo1' } });
  assert.equal(r.status, 302);
  return c;
}
const ticketsOf = (s, ev) => s.app.db.prepare('SELECT * FROM tickets WHERE event_id = ? ORDER BY created_at, id').all(ev);

test('F03 gateway simulado: mapeamento por final do cartão', () => {
  assert.equal(gateway.isValidCard('4000000000000001'), true);
  for (const bad of ['123', '40000000000000011', '400000000000000a', 4000000000000001]) assert.equal(gateway.isValidCard(bad), false);
  const chk = (card, outcome, min, max) => {
    for (let i = 0; i < 50; i++) {
      const r = gateway.simulate(card);
      assert.equal(r.outcome, outcome);
      assert.ok(r.delayMs >= min && r.delayMs <= max, `${card} ${r.delayMs}`);
    }
  };
  chk('4000000000000001', 'approve', 2000, 5000);
  chk('4000000000000002', 'decline', 2000, 5000);
  chk('4000000000000003', 'approve', 30000, 40000);
  chk('4000000000000004', 'decline', 30000, 40000);
  chk('4000000000000009', 'decline', 2000, 5000);
});

test('F03 compra (escala rápida)', async (t) => {
  const s = await startApp({ scale: 0.01 });
  t.after(() => s.stop());
  const a = new Client(s.base); await a.login(ORG_A);

  await t.test('compra pela vitrine nasce pendente, confirma e aparece em Meus ingressos (R06, R08, R09, CF-02)', async () => {
    const ev = await publishedEvent(a);
    const p = await newParticipant(s.base);
    const r = await p.post(`/events/${ev}/purchase`, { form: { cardNumber: '4000000000000001' } });
    assert.equal(r.status, 302);
    const [tk] = ticketsOf(s, ev);
    assert.equal(tk.status, 'pending');
    assert.match(tk.code, /^[A-Z2-9]{8}$/);
    await waitFor(() => ticketsOf(s, ev)[0].status === 'confirmed');
    const mine = await p.get('/my-tickets');
    assert.match(mine.text, /Show F03/);
    assert.match(mine.text, /confirmado/);
    assert.ok(mine.text.includes(tk.code));
  });

  await t.test('recusa (0002) libera a vaga (R08)', async () => {
    const ev = await publishedEvent(a, { capacity: '1' });
    const p = await newParticipant(s.base);
    await p.post(`/events/${ev}/purchase`, { form: { cardNumber: '4000000000000002' } });
    await waitFor(() => ticketsOf(s, ev)[0].status === 'declined');
    assert.equal(s.app.seats(ev).available, 1);
  });

  await t.test('cartão sem 16 dígitos é rejeitado antes de criar ingresso (R06)', async () => {
    const ev = await publishedEvent(a);
    const p = await newParticipant(s.base);
    const r = await p.post(`/events/${ev}/purchase`, { form: { cardNumber: '123' } });
    assert.equal(r.status, 422);
    assert.match(r.text, /16 dígitos/);
    assert.equal(ticketsOf(s, ev).length, 0);
  });

  await t.test('visitante é mandado ao login; rascunho não vende (CF-02, CF-03)', async () => {
    const ev = await publishedEvent(a);
    const v = await new Client(s.base).post(`/events/${ev}/purchase`, { form: { cardNumber: '4000000000000001' } });
    assert.equal(v.status, 302);
    assert.match(v.location, /^\/login/);
    const r = await a.post('/organizer/events/new', { form: evForm({ name: 'Rascunho F03' }) });
    const draft = r.location.match(/evt_[a-z0-9]+/)[0];
    const p = await newParticipant(s.base);
    const d = await p.post(`/events/${draft}/purchase`, { form: { cardNumber: '4000000000000001' } });
    assert.equal(d.status, 404);
    assert.match(d.text, /Evento não disponível/);
  });

  await t.test('sem vaga: vitrine mostra Ingressos esgotados e a compra é recusada (R07)', async () => {
    const ev = await publishedEvent(a, { capacity: '1', name: 'Lotado F03' });
    const p1 = await newParticipant(s.base);
    await p1.post(`/events/${ev}/purchase`, { form: { cardNumber: '4000000000000001' } });
    const p2 = await newParticipant(s.base);
    const page = await p2.get(`/events/${ev}`);
    assert.match(page.text, /Ingressos esgotados/);
    assert.doesNotMatch(page.text, /name="cardNumber"/);
    const r = await p2.post(`/events/${ev}/purchase`, { form: { cardNumber: '4000000000000001' } });
    assert.equal(r.status, 409);
    assert.match(r.text, /Ingressos esgotados/);
    assert.match((await new Client(s.base).get('/')).text, /Lotado F03[\s\S]*Ingressos esgotados/);
  });

  await t.test('30 compras simultâneas pela vitrine, 5 eventos de lotação 5: nunca passa da lotação (R07)', async () => {
    const buyers = [];
    for (let i = 0; i < 30; i++) buyers.push(await newParticipant(s.base));
    for (let round = 0; round < 5; round++) {
      const ev = await publishedEvent(a, { capacity: '5', name: 'Rajada ' + round });
      const rs = await Promise.all(buyers.map((b) => b.post(`/events/${ev}/purchase`, { form: { cardNumber: '4000000000000001' } })));
      const ok = rs.filter((r) => r.status === 302).length;
      const sold = rs.filter((r) => r.status === 409).length;
      assert.deepEqual([ok, sold], [5, 25], `rodada ${round}`);
      assert.equal(s.app.seats(ev).occupied, 5);
    }
  });

  await t.test('preço gravado por compra (R03, CF-04)', async () => {
    const ev = await publishedEvent(a, { capacity: '3' });
    const p = await newParticipant(s.base);
    await p.post(`/events/${ev}/purchase`, { form: { cardNumber: '4000000000000001' } });
    const up = await a.post(`/organizer/events/${ev}`, { form: evForm({ capacity: '3', price: '150,00' }) });
    assert.equal(up.status, 302);
    await p.post(`/events/${ev}/purchase`, { form: { cardNumber: '4000000000000001' } });
    assert.deepEqual(ticketsOf(s, ev).map((x) => x.price_cents), [10000, 15000]);
  });

  await t.test('resposta tardia do gateway não altera ingresso que não está pendente', async () => {
    const ev = await publishedEvent(a, { capacity: '3' });
    const r = s.app.tickets.purchase({ eventId: ev, channel: 'partner', buyerEmail: 'x@example.com', cardNumber: '4000000000000001' });
    s.app.db.prepare("UPDATE tickets SET status='cancelled' WHERE id=?").run(r.ticket.id);
    const pay = s.app.db.prepare('SELECT id FROM payments WHERE ticket_id=?').get(r.ticket.id);
    assert.equal(s.app.tickets.applyGatewayResult(pay.id), false);
    assert.equal(s.app.tickets.getTicket(r.ticket.id).status, 'cancelled');
  });

  await t.test('trigger do banco impede passar da lotação mesmo fora do serviço (R07)', async () => {
    const ev = await publishedEvent(a, { capacity: '1' });
    s.app.tickets.purchase({ eventId: ev, channel: 'partner', buyerEmail: 'y@example.com', cardNumber: '4000000000000001' });
    assert.throws(() => s.app.db.prepare(`INSERT INTO tickets (id, code, event_id, buyer_email, channel, status, price_cents, created_at, updated_at)
      VALUES ('tkt_x', 'XXXXXXXX', ?, 'z@example.com', 'web', 'pending', 100, 'n', 'n')`).run(ev), /sold_out/);
  });
});

test('F03 lotação × compras pendentes (gateway lento real)', async (t) => {
  const s = await startApp({ scale: 1 });
  t.after(() => s.stop());
  const a = new Client(s.base); await a.login(ORG_A);
  const ev = await publishedEvent(a, { capacity: '2' });
  for (let i = 0; i < 2; i++) {
    const p = await newParticipant(s.base);
    await p.post(`/events/${ev}/purchase`, { form: { cardNumber: '4000000000000003' } }); // fica pendente ≥ 30 s
  }
  assert.equal(s.app.seats(ev).occupied, 2);
  const down = await a.post(`/organizer/events/${ev}`, { form: evForm({ capacity: '1' }) });
  assert.equal(down.status, 422);
  assert.match(down.text, /vagas ocupadas \(2\)/);
  assert.throws(() => s.app.db.prepare('UPDATE events SET capacity=1 WHERE id=?').run(ev), /capacity_below_occupied/);
  const up = await a.post(`/organizer/events/${ev}`, { form: evForm({ capacity: '3' }) });
  assert.equal(up.status, 302);
  assert.equal(s.app.seats(ev).available, 1);
});
