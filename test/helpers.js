'use strict';
// Helpers de teste: app isolado (banco temporário, porta aleatória) e cliente HTTP com cookies.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/server');

async function startApp(opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catraca-test-'));
  const app = createApp({ dataDir: dir, gatewayDelayScale: opts.scale ?? 0.01, ...opts });
  const port = await app.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${port}`;
  return {
    app, base, dir,
    async stop() { await app.close(); fs.rmSync(dir, { recursive: true, force: true }); },
  };
}

class Client {
  constructor(base) { this.base = base; this.cookies = {}; }
  async req(method, p, { form, json: body, headers = {}, follow = false } = {}) {
    const h = { ...headers };
    const c = Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ');
    if (c) h.cookie = c;
    let payload;
    if (form) { h['content-type'] = 'application/x-www-form-urlencoded'; payload = new URLSearchParams(form).toString(); }
    if (body !== undefined) { h['content-type'] = 'application/json'; payload = typeof body === 'string' ? body : JSON.stringify(body); }
    const r = await fetch(this.base + p, { method, headers: h, body: payload, redirect: 'manual' });
    for (const sc of r.headers.getSetCookie?.() || []) {
      const [kv] = sc.split(';'); const i = kv.indexOf('=');
      const k = kv.slice(0, i); const v = kv.slice(i + 1);
      if (v) this.cookies[k] = v; else delete this.cookies[k];
    }
    const text = await r.text();
    const res = { status: r.status, text, headers: r.headers, location: r.headers.get('location') };
    try { res.json = JSON.parse(text); } catch { /* html */ }
    if (follow && r.status === 302 && res.location) return this.req('GET', res.location);
    return res;
  }
  get(p, o) { return this.req('GET', p, o); }
  post(p, o) { return this.req('POST', p, o); }
  async login(email, password = 'catraca123') {
    const r = await this.post('/login', { form: { email, password } });
    if (r.status !== 302) throw new Error('login falhou: ' + r.status);
    return r;
  }
}

const ORG_A = 'org.a@catraca.dev';
const ORG_B = 'org.b@catraca.dev';
const PARTICIPANT = 'participante@catraca.dev';
const KEY = 'catraca-parceiro-dev-key';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// "YYYY-MM-DDTHH:MM" em horário de Brasília, deslocado em dias a partir de agora
function localInput(daysFromNow) {
  const t = new Date(Date.now() + daysFromNow * 86400000 - 3 * 3600000);
  return t.toISOString().slice(0, 16);
}

async function waitFor(fn, { timeout = 5000, interval = 25 } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('waitFor: timeout');
    await sleep(interval);
  }
}

module.exports = { startApp, Client, ORG_A, ORG_B, PARTICIPANT, KEY, sleep, localInput, waitFor };
