'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, Client, ORG_A, ORG_B, PARTICIPANT, localInput } = require('./helpers');
const { parseMoneyToCents } = require('../src/events');

const evForm = (o = {}) => ({ name: 'Jazz no Porão', startsAt: localInput(30), venue: 'Bar do Zé', capacity: '2', price: '100,00', ...o });

async function createEvent(c, o) {
  const r = await c.post('/organizer/events/new', { form: evForm(o) });
  assert.equal(r.status, 302, r.text);
  return r.location.match(/evt_[a-z0-9]+/)[0];
}

test('F02 eventos', async (t) => {
  const s = await startApp();
  t.after(() => s.stop());
  const a = new Client(s.base); await a.login(ORG_A);
  const b = new Client(s.base); await b.login(ORG_B);

  await t.test('preço em reais → centavos', () => {
    assert.equal(parseMoneyToCents('100,00'), 10000);
    assert.equal(parseMoneyToCents('150'), 15000);
    assert.equal(parseMoneyToCents('R$ 20.5'), 2050);
    assert.equal(parseMoneyToCents('abc'), null);
  });

  await t.test('validações de R01 (lotação, preço, data passada)', async () => {
    for (const [o, msg] of [[{ capacity: '0' }, /Lotação/], [{ price: '0' }, /Preço/], [{ startsAt: localInput(-1) }, /futuro/], [{ name: '' }, /nome/]]) {
      const r = await a.post('/organizer/events/new', { form: evForm(o) });
      assert.equal(r.status, 422);
      assert.match(r.text, msg);
    }
    assert.equal(s.app.db.prepare('SELECT COUNT(*) n FROM events').get().n, 0);
  });

  let e1;
  await t.test('rascunho fora da vitrine; publicado aparece (R02)', async () => {
    e1 = await createEvent(a, { name: 'Evento Rascunho' });
    const pub = new Client(s.base);
    assert.doesNotMatch((await pub.get('/')).text, /Evento Rascunho/);
    assert.equal((await pub.get(`/events/${e1}`)).status, 404);
    const r = await a.post(`/organizer/events/${e1}/publish`);
    assert.equal(r.status, 302);
    assert.match((await pub.get('/')).text, /Evento Rascunho/);
    assert.equal((await pub.get(`/events/${e1}`)).status, 200);
  });

  await t.test('página de gestão com URL própria (R04)', async () => {
    const r = await a.get(`/organizer/events/${e1}`);
    assert.equal(r.status, 200);
    assert.match(r.text, /Editar evento/);
    assert.match(r.text, /data-event-status="published"/);
  });

  await t.test('edição: data passada rejeitada; aumentar lotação aceito; reduzir abaixo das ocupadas rejeitado (R01, R03)', async () => {
    const past = await a.post(`/organizer/events/${e1}`, { form: evForm({ name: 'Evento Rascunho', startsAt: localInput(-1) }) });
    assert.equal(past.status, 422);
    assert.match(past.text, /futuro/);
    const up = await a.post(`/organizer/events/${e1}`, { form: evForm({ name: 'Evento Rascunho', capacity: '5' }) });
    assert.equal(up.status, 302);
    assert.equal(s.app.db.prepare('SELECT capacity FROM events WHERE id=?').get(e1).capacity, 5);
    const orig = s.app.seats;
    s.app.seats = () => ({ occupied: 2, available: 3 });
    try {
      const down = await a.post(`/organizer/events/${e1}`, { form: evForm({ name: 'Evento Rascunho', capacity: '1' }) });
      assert.equal(down.status, 422);
      assert.match(down.text, /vagas ocupadas \(2\)/);
      const ok = await a.post(`/organizer/events/${e1}`, { form: evForm({ name: 'Evento Rascunho', capacity: '2' }) });
      assert.equal(ok.status, 302);
    } finally { s.app.seats = orig; }
  });

  await t.test('isolamento entre organizadores (R13)', async () => {
    const list = await b.get('/organizer');
    assert.doesNotMatch(list.text, /Evento Rascunho/);
    for (const p of [`/organizer/events/${e1}`]) {
      const r = await b.get(p);
      assert.equal(r.status, 404);
      assert.doesNotMatch(r.text, /Evento Rascunho|Bar do Zé/);
    }
    const edit = await b.post(`/organizer/events/${e1}`, { form: evForm({ name: 'Hackeado' }) });
    assert.equal(edit.status, 404);
    assert.equal(s.app.db.prepare('SELECT name FROM events WHERE id=?').get(e1).name, 'Evento Rascunho');
  });

  await t.test('CF-01: participante 403 e visitante redirecionado na gestão', async () => {
    const p = new Client(s.base); await p.login(PARTICIPANT);
    const r = await p.get('/organizer/events/new');
    assert.equal(r.status, 403);
    const r2 = await p.get(`/organizer/events/${e1}`);
    assert.equal(r2.status, 403);
    assert.doesNotMatch(r2.text, /Evento Rascunho/);
    const v = await new Client(s.base).get(`/organizer/events/${e1}`);
    assert.equal(v.status, 302);
    assert.match(v.location, /^\/login/);
    const vc = await new Client(s.base).post('/organizer/events/new', { form: evForm() });
    assert.equal(vc.status, 302);
  });
});
