'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, Client, ORG_A, ORG_B, PARTICIPANT } = require('./helpers');
const { seed } = require('../src/seed');

test('F01 fundação', async (t) => {
  const s = await startApp();
  t.after(() => s.stop());

  await t.test('health informa gateway simulado (F01-AC07)', async () => {
    const r = await new Client(s.base).get('/health');
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { ok: true, gateway: 'simulated' });
  });

  await t.test('seed é idempotente e cria A, B e participante (F01-AC05)', () => {
    assert.equal(seed(s.app.db), 0);
    const rows = s.app.db.prepare('SELECT email, role FROM users ORDER BY email').all();
    assert.deepEqual(rows.map((r) => [r.email, r.role]), [[ORG_A, 'organizer'], [ORG_B, 'organizer'], [PARTICIPANT, 'participant']]);
  });

  await t.test('login das contas da seed; senha errada é rejeitada', async () => {
    for (const e of [ORG_A, ORG_B, PARTICIPANT]) {
      const c = new Client(s.base);
      const r = await c.login(e);
      assert.ok(c.cookies.sid, 'cookie de sessão');
      assert.equal(r.status, 302);
    }
    const bad = await new Client(s.base).post('/login', { form: { email: ORG_A, password: 'x' } });
    assert.equal(bad.status, 401);
    assert.match(bad.text, /E-mail ou senha inválidos/);
  });

  await t.test('cadastro, entrar e sair; e-mail duplicado (F01-AC04)', async () => {
    const c = new Client(s.base);
    const r = await c.post('/signup', { form: { name: 'Ana', email: 'ana@example.com', password: 'segredo1' } });
    assert.equal(r.status, 302);
    const home = await c.get('/');
    assert.match(home.text, /Olá, Ana/);
    const dup = await new Client(s.base).post('/signup', { form: { name: 'Outra', email: 'ANA@example.com', password: 'segredo1' } });
    assert.equal(dup.status, 422);
    assert.match(dup.text, /E-mail já cadastrado/);
    assert.equal((await c.get('/my-tickets')).status, 200);
    await c.post('/logout');
    const mt = await c.get('/my-tickets');
    assert.equal(mt.status, 302);
    assert.match(mt.location, /^\/login/);
    const after = await c.get('/');
    assert.doesNotMatch(after.text, /Olá, Ana/);
    const relog = await c.post('/login', { form: { email: 'ana@example.com', password: 'segredo1' } });
    assert.equal(relog.status, 302);
  });

  await t.test('visitante e participante não acessam a área de organizador (F01-AC06)', async () => {
    const v = await new Client(s.base).get('/organizer');
    assert.equal(v.status, 302);
    assert.match(v.location, /^\/login/);
    const p = new Client(s.base); await p.login(PARTICIPANT);
    const r = await p.get('/organizer');
    assert.equal(r.status, 403);
    const o = new Client(s.base); await o.login(ORG_A);
    assert.equal((await o.get('/organizer')).status, 200);
  });
});
