'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, Client, ORG_A, ORG_B, PARTICIPANT, localInput, waitFor, sleep } = require('./helpers');
const { cancelEvent } = require('../src/cancel');

const evForm = (o = {}) => ({ name: 'Show F06', startsAt: localInput(30), venue: 'Teatro', capacity: '5', price: '80,00', ...o });
async function draftEvent(org, o) {
  const r = await org.post('/organizer/events/new', { form: evForm(o) });
  assert.equal(r.status, 302);
  return r.location.match(/evt_[a-z0-9]+/)[0];
}
async function publishedEvent(org, o) {
  const id = await draftEvent(org, o);
  await org.post(`/organizer/events/${id}/publish`);
  return id;
}
const buy = (s, eventId, cardNumber, n = 0) => s.app.tickets.purchase({ eventId, channel: 'partner', buyerEmail: `c${n}@example.com`, cardNumber });
const status = (s, id) => s.app.tickets.getTicket(id).status;
const eventStatus = (s, id) => s.app.events.getEvent(id).status;
const paymentOf = (s, ticketId) => s.app.db.prepare('SELECT * FROM payments WHERE ticket_id = ?').get(ticketId);

test('F06 cancelamento (escala rápida)', async (t) => {
  const s = await startApp({ scale: 0.01 });
  t.after(() => s.stop());
  const a = new Client(s.base); await a.login(ORG_A);
  const b = new Client(s.base); await b.login(ORG_B);

  await t.test('botão "Cancelar evento" só em publicado; rascunho não tem (slot actions)', async () => {
    const pub = await publishedEvent(a);
    const page = await a.get(`/organizer/events/${pub}`);
    assert.match(page.text, new RegExp(`action="/organizer/events/${pub}/cancel"`));
    assert.match(page.text, /Cancelar evento/);
    const draft = await draftEvent(a);
    const dp = await a.get(`/organizer/events/${draft}`);
    assert.doesNotMatch(dp.text, /Cancelar evento/);
    assert.doesNotMatch(dp.text, /data-cancelled/);
  });

  await t.test('cancela publicado: 302, página mostra "Evento cancelado", confirmados→refunded e pendentes→cancelled (R11, CF-10)', async () => {
    const ev = await publishedEvent(a);
    const ok = buy(s, ev, '4000000000000001', 1);
    await waitFor(() => status(s, ok.ticket.id) === 'confirmed');
    // 0003 com escala 0.01 responde em 300–400 ms: ainda pendente no cancelamento
    const pend = buy(s, ev, '4000000000000003', 2);
    assert.equal(status(s, pend.ticket.id), 'pending');
    assert.equal(s.app.seats(ev).occupied, 2);

    const r = await a.post(`/organizer/events/${ev}/cancel`);
    assert.equal(r.status, 302);
    assert.equal(r.location, `/organizer/events/${ev}?msg=cancelled`);
    // imediato (bem abaixo dos 10 s de R11)
    assert.equal(status(s, ok.ticket.id), 'refunded');
    assert.equal(status(s, pend.ticket.id), 'cancelled');
    const evRow = s.app.events.getEvent(ev);
    assert.equal(evRow.status, 'cancelled');
    assert.ok(evRow.cancelled_at);
    assert.ok(paymentOf(s, pend.ticket.id).processed_at, 'pagamento pendente marcado como processado');

    const page = await a.get(r.location);
    assert.equal(page.status, 200);
    assert.match(page.text, /<p class="error" data-cancelled="1">Evento cancelado<\/p>/);
    assert.doesNotMatch(page.text, /Cancelar evento/);
    assert.doesNotMatch(page.text, /Salvar alterações/);
  });

  await t.test('resposta tardia do gateway (applyGatewayResult após cancelar) não altera status (R08, R11)', async () => {
    const ev = await publishedEvent(a);
    const p1 = buy(s, ev, '4000000000000003', 3); // aprovaria
    const p2 = buy(s, ev, '4000000000000004', 4); // recusaria
    assert.ok(cancelEvent(s.app.db, ev).ok);
    for (const p of [p1, p2]) {
      const pay = paymentOf(s, p.ticket.id);
      assert.equal(s.app.tickets.applyGatewayResult(pay.id), false);
      // mesmo que o pagamento fosse reaberto, a guarda status='pending' segura
      s.app.db.prepare('UPDATE payments SET processed_at = NULL WHERE id = ?').run(pay.id);
      assert.equal(s.app.tickets.applyGatewayResult(pay.id), false);
      assert.equal(status(s, p.ticket.id), 'cancelled');
    }
  });

  await t.test('cancelado some da vitrine e de listOnSale; compra ⇒ event_not_available; vagas = 0 (R02, R05, CF-09)', async () => {
    const ev = await publishedEvent(a, { name: 'Some Da Vitrine F06' });
    assert.match((await new Client(s.base).get('/')).text, /Some Da Vitrine F06/);
    assert.ok(s.app.events.listOnSale().some((e) => e.id === ev));
    assert.equal((await a.post(`/organizer/events/${ev}/cancel`)).status, 302);
    assert.doesNotMatch((await new Client(s.base).get('/')).text, /Some Da Vitrine F06/);
    assert.ok(!s.app.events.listOnSale().some((e) => e.id === ev));
    assert.equal((await new Client(s.base).get(`/events/${ev}`)).status, 404);
    assert.deepEqual(buy(s, ev, '4000000000000001', 5), { error: 'event_not_available' });
    assert.equal(s.app.seats(ev).available, 0);
    assert.equal(s.app.seats(ev).occupied, 0);
  });

  await t.test('irreversível: editar e publicar ⇒ 409; cancelar de novo ⇒ 409 (R11, CF-09)', async () => {
    const ev = await publishedEvent(a);
    await a.post(`/organizer/events/${ev}/cancel`);
    const ed = await a.post(`/organizer/events/${ev}`, { form: evForm({ name: 'Ressuscitado' }) });
    assert.equal(ed.status, 409);
    assert.match(ed.text, /Evento cancelado não pode ser editado/);
    const pub = await a.post(`/organizer/events/${ev}/publish`);
    assert.equal(pub.status, 409);
    const again = await a.post(`/organizer/events/${ev}/cancel`);
    assert.equal(again.status, 409);
    assert.match(again.text, /já está cancelado/);
    assert.match(again.text, /data-cancelled="1"/);
    assert.equal(eventStatus(s, ev), 'cancelled');
    assert.equal(s.app.events.getEvent(ev).name, 'Show F06');
  });

  await t.test('cancelar rascunho ⇒ 409 e continua rascunho', async () => {
    const ev = await draftEvent(a);
    const r = await a.post(`/organizer/events/${ev}/cancel`);
    assert.equal(r.status, 409);
    assert.match(r.text, /Só eventos publicados/);
    assert.equal(eventStatus(s, ev), 'draft');
    assert.deepEqual(cancelEvent(s.app.db, ev), { error: 'not_published' });
  });

  await t.test('organizador B ⇒ 404 sem dados; evento de A continua publicado (R13)', async () => {
    const ev = await publishedEvent(a, { name: 'Segredo De A F06' });
    const tk = buy(s, ev, '4000000000000001', 6);
    const r = await b.post(`/organizer/events/${ev}/cancel`);
    assert.equal(r.status, 404);
    assert.doesNotMatch(r.text, /Segredo De A F06/);
    assert.equal(eventStatus(s, ev), 'published');
    assert.notEqual(status(s, tk.ticket.id), 'refunded');
    assert.notEqual(status(s, tk.ticket.id), 'cancelled');
  });

  await t.test('visitante e participante não cancelam', async () => {
    const ev = await publishedEvent(a);
    const v = await new Client(s.base).post(`/organizer/events/${ev}/cancel`);
    assert.equal(v.status, 302);
    assert.match(v.location, /^\/login/);
    const p = new Client(s.base); await p.login(PARTICIPANT);
    assert.equal((await p.post(`/organizer/events/${ev}/cancel`)).status, 403);
    assert.equal(eventStatus(s, ev), 'published');
  });

  await t.test('evento inexistente ⇒ 404', async () => {
    assert.equal((await a.post('/organizer/events/evt_naoexiste/cancel')).status, 404);
    assert.deepEqual(cancelEvent(s.app.db, 'evt_naoexiste'), { error: 'not_found' });
  });
});

test('F06 resposta tardia real do gateway (cartão 0003 pendente) não altera o cancelado', async (t) => {
  // escala 0.002: 0003 responde em 60–80 ms (fica pendente no momento do cancelamento); 0001 em 4–10 ms.
  const s = await startApp({ scale: 0.002 });
  t.after(() => s.stop());
  const a = new Client(s.base); await a.login(ORG_A);
  const ev = await publishedEvent(a);
  const conf = buy(s, ev, '4000000000000001', 7);
  await waitFor(() => status(s, conf.ticket.id) === 'confirmed');
  const pend = buy(s, ev, '4000000000000003', 8);
  assert.equal(status(s, pend.ticket.id), 'pending');
  const r = await a.post(`/organizer/events/${ev}/cancel`);
  assert.equal(r.status, 302);
  assert.equal(status(s, pend.ticket.id), 'cancelled');
  assert.equal(status(s, conf.ticket.id), 'refunded');
  await sleep(200); // passa do prazo da resposta do gateway (timer + varredor)
  assert.equal(status(s, pend.ticket.id), 'cancelled');
  assert.equal(status(s, conf.ticket.id), 'refunded');
  assert.equal(s.app.seats(ev).available, 0);
});
