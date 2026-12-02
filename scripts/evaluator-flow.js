'use strict';
// Fluxo do avaliador (passos 2–16 do brief) automatizado contra um produto rodando.
// Uso: BASE=http://localhost:3000 KEY=catraca-parceiro-dev-key npm run flow
// Usa os atrasos REAIS do gateway (o produto deve estar no modo padrão). Dura ~2–3 minutos.
const BASE = process.env.BASE || 'http://localhost:3000';
const KEY = process.env.KEY || 'catraca-parceiro-dev-key';
const PW = 'catraca123';
const A = 'org.a@catraca.dev', B = 'org.b@catraca.dev', P = 'participante@catraca.dev';

let failures = 0;
const t0 = Date.now();
const ts = () => `[${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s]`;
function check(step, ok, msg, extra = '') {
  console.log(`${ts()} ${ok ? 'PASS' : 'FAIL'} passo ${step}: ${msg}${extra ? ' — ' + extra : ''}`);
  if (!ok) failures++;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeoutMs, interval = 250) {
  const end = Date.now() + timeoutMs;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(interval); }
}
function localInput(days) { return new Date(Date.now() + days * 86400000 - 3 * 3600000).toISOString().slice(0, 16); }

class Client {
  constructor() { this.cookies = {}; }
  async req(method, path, { form, json, headers = {} } = {}) {
    const h = { ...headers };
    const c = Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ');
    if (c) h.cookie = c;
    let body;
    if (form) { h['content-type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString(); }
    if (json !== undefined) { h['content-type'] = 'application/json'; body = typeof json === 'string' ? json : JSON.stringify(json); }
    const r = await fetch(BASE + path, { method, headers: h, body, redirect: 'manual' });
    for (const sc of r.headers.getSetCookie?.() || []) { const [kv] = sc.split(';'); const i = kv.indexOf('='); const v = kv.slice(i + 1); if (v) this.cookies[kv.slice(0, i)] = v; else delete this.cookies[kv.slice(0, i)]; }
    const text = await r.text(); let data; try { data = JSON.parse(text); } catch { /* html */ }
    return { status: r.status, text, json: data, location: r.headers.get('location') };
  }
  get(p, o) { return this.req('GET', p, o); }
  post(p, o) { return this.req('POST', p, o); }
  async login(email) { const r = await this.post('/login', { form: { email, password: PW } }); if (r.status !== 302) throw new Error('login ' + email + ' falhou'); return this; }
}
const api = {
  list: () => new Client().get('/api/partner/events', { headers: { 'X-Api-Key': KEY } }),
  buy: (ev, card, email = `flow${Math.random().toString(36).slice(2, 8)}@example.com`) => new Client().post(`/api/partner/events/${ev}/purchases`, { json: { buyerEmail: email, cardNumber: card }, headers: { 'X-Api-Key': KEY } }),
  ticket: (id) => new Client().get(`/api/partner/tickets/${id}`, { headers: { 'X-Api-Key': KEY } }),
};
const evForm = (name, days, cap, price) => ({ name, startsAt: localInput(days), venue: 'Bar do Fluxo', capacity: String(cap), price });
async function createEvent(org, name, cap, price, publish = true) {
  const r = await org.post('/organizer/events/new', { form: evForm(name, 30, cap, price) });
  const id = (r.location || '').match(/evt_[a-z0-9]+/)?.[0];
  if (publish && id) await org.post(`/organizer/events/${id}/publish`);
  return id;
}
async function checkin(org, ev, code) {
  const r = await org.post(`/organizer/events/${ev}/checkin`, { form: { code } });
  const page = r.status === 302 ? await org.get(r.location) : r;
  return (page.text.match(/class="checkin-result"[^>]*>([^<]*)</) || [])[1] || '(sem mensagem)';
}
async function panel(org, ev) {
  const r = await org.get(`/organizer/events/${ev}`);
  const out = {};
  for (const m of r.text.matchAll(/data-metric="(\w+)"[^>]*>([^<]*)</g)) out[m[1]] = m[2].trim();
  return out;
}
const apiStatus = async (id) => (await api.ticket(id)).json?.status;

(async () => {
  console.log(`Fluxo do avaliador contra ${BASE}`);
  const a = await new Client().login(A);
  const suffix = Date.now().toString(36);

  // 2
  const E1name = 'E1 Jazz ' + suffix;
  const E1 = await createEvent(a, E1name, 2, '100,00', false);
  check(2, !!E1, 'E1 criado como rascunho', E1);
  check(2, !(await new Client().get('/')).text.includes(E1name), 'rascunho fora da vitrine');
  check(2, !(await api.list()).json.some((e) => e.id === E1), 'rascunho fora da API');
  // 3
  const past = await a.post('/organizer/events/new', { form: evForm('Passado ' + suffix, -1, 2, '100,00') });
  check(3, past.status === 422, 'data de ontem rejeitada', `HTTP ${past.status}`);
  // 4
  await a.post(`/organizer/events/${E1}/publish`);
  check(4, (await new Client().get('/')).text.includes(E1name), 'E1 publicado aparece na vitrine');
  const l4 = (await api.list()).json.find((e) => e.id === E1);
  check(4, l4 && l4.availableSeats === 2 && l4.priceCents === 10000, 'API: availableSeats 2, priceCents 10000', JSON.stringify(l4));
  // 5
  const part = new Client();
  await part.post('/signup', { form: { name: 'Fluxo', email: `fluxo-${suffix}@example.com`, password: 'segredo1' } });
  const buy5 = await part.post(`/events/${E1}/purchase`, { form: { cardNumber: '4000000000000001' } });
  const tStart5 = Date.now();
  const mine5 = await part.get('/my-tickets');
  check(5, buy5.status === 302 && /data-status="pending"/.test(mine5.text), 'compra pela vitrine aparece pendente');
  const conf5 = await until(async () => { const m = await part.get('/my-tickets'); return /data-status="confirmed"/.test(m.text) && m.text; }, 5000);
  check(5, !!conf5, 'confirmado em até 5 s', `${((Date.now() - tStart5) / 1000).toFixed(1)}s`);
  const C1 = (conf5 || mine5.text).match(/<code>([A-Z0-9]{8})<\/code>/)?.[1];
  check(5, !!C1 && /confirmado/.test(conf5 || ''), 'Meus ingressos mostra evento, status e código', C1);
  // 6
  const r6 = await api.buy(E1, '4000000000000004', 't2@example.com');
  const t6 = Date.now();
  check(6, r6.status === 202 && r6.json?.status === 'pending', 'API 0004 ⇒ 202 pending', JSON.stringify(r6.json));
  const T2 = r6.json?.ticketId, C2 = r6.json?.code;
  check(6, (await api.list()).json.find((e) => e.id === E1)?.availableSeats === 0, 'E1 availableSeats 0');
  // 7
  const r7 = await api.buy(E1, '4000000000000001');
  check(7, r7.status === 409 && r7.json?.error === 'sold_out', 'API 409 sold_out', `HTTP ${r7.status} ${JSON.stringify(r7.json)}`);
  check(7, /Ingressos esgotados/.test((await part.get(`/events/${E1}`)).text), 'vitrine exibe Ingressos esgotados');
  check(7, Date.now() - t6 < 30000, 'antes de 30 s do passo 6');
  // 8
  await sleep(Math.max(0, 45000 - (Date.now() - t6)));
  check(8, (await apiStatus(T2)) === 'declined', 'T2 declined após 45 s');
  check(8, (await api.list()).json.find((e) => e.id === E1)?.availableSeats === 1, 'E1 availableSeats 1');
  const T3 = (await api.buy(E1, '4000000000000001')).json?.ticketId;
  check(8, !!(await until(async () => (await apiStatus(T3)) === 'confirmed', 5000)), 'T3 confirmed em até 5 s');
  // 9
  const red = await a.post(`/organizer/events/${E1}`, { form: evForm(E1name, 30, 1, '100,00') });
  check(9, red.status === 422, 'reduzir lotação para 1 rejeitado', `HTTP ${red.status}`);
  const upd = await a.post(`/organizer/events/${E1}`, { form: evForm(E1name, 30, 3, '150,00') });
  check(9, upd.status === 302, 'preço 150 e lotação 3 aceitos');
  const T4 = (await api.buy(E1, '4000000000000001')).json?.ticketId;
  await until(async () => (await apiStatus(T4)) === 'confirmed', 6000);
  const p9 = await panel(a, E1);
  check(9, p9.confirmed === '3' && p9.pending === '0' && p9.checkins === '0' && p9.available === '0' && p9.revenue === 'R$ 350,00' && p9.refunded === '0', 'painel E1 (3,0,0,0,R$ 350,00,0)', JSON.stringify(p9));
  // 10
  check(10, (await checkin(a, E1, C1)) === 'Entrada liberada', 'C1 ⇒ Entrada liberada');
  check(10, (await checkin(a, E1, C1)) === 'Ingresso já utilizado', 'C1 de novo ⇒ Ingresso já utilizado');
  check(10, (await checkin(a, E1, C2)) === 'Ingresso não confirmado', 'C2 ⇒ Ingresso não confirmado');
  check(10, (await checkin(a, E1, 'ZZZZZZZZ')) === 'Ingresso inválido para este evento', 'ZZZZZZZZ ⇒ inválido');
  check(10, (await panel(a, E1)).checkins === '1', 'painel Check-ins 1');
  const url = `/organizer/events/${E1}`;
  // 11
  const b = await new Client().login(B);
  check(11, !(await b.get('/organizer')).text.includes(E1name), 'B não vê E1 na lista');
  const bUrl = await b.get(url);
  check(11, !bUrl.text.includes(E1name) && !bUrl.text.includes('R$ 350,00'), 'B não vê dados de E1 pelo endereço', `HTTP ${bUrl.status}`);
  const E2 = await createEvent(b, 'E2 ' + suffix, 1, '20,00');
  check(11, (await api.list()).json.some((e) => e.id === E2), 'E2 de B na API');
  const C3 = (await api.buy(E2, '4000000000000001')).json?.code;
  const ps = await new Client().login(P);
  const psUrl = await ps.get(url), vUrl = await new Client().get(url);
  check(11, !psUrl.text.includes(E1name) && !vUrl.text.includes(E1name), 'participante e visitante não veem E1', `HTTP ${psUrl.status}/${vUrl.status}`);
  check(11, (await checkin(a, E1, C3)) === 'Ingresso inválido para este evento', 'C3 (de E2) no check-in de E1 ⇒ inválido');
  // 12
  const E3name = 'E3 ' + suffix;
  const E3 = await createEvent(a, E3name, 5, '50,00');
  const r5 = await api.buy(E3, '4000000000000003'); const t5 = Date.now(); const T5 = r5.json?.ticketId;
  const r6b = await api.buy(E3, '4000000000000001'); const T6 = r6b.json?.ticketId; const C6 = r6b.json?.code;
  check(12, !!(await until(async () => (await apiStatus(T6)) === 'confirmed', 6000)), 'T6 confirmed');
  const cx = await a.post(`/organizer/events/${E3}/cancel`);
  const tCancel = Date.now();
  check(12, cx.status === 302 && Date.now() - t5 < 30000, 'E3 cancelado antes de 30 s de T5', `${((tCancel - t5) / 1000).toFixed(1)}s`);
  // 13
  check(13, !(await new Client().get('/')).text.includes(E3name) && !(await api.list()).json.some((e) => e.id === E3), 'E3 fora da vitrine e da API');
  const b13 = await api.buy(E3, '4000000000000001');
  check(13, b13.status === 404 && b13.json?.error === 'event_not_available', 'compra E3 ⇒ 404 event_not_available');
  const ok13 = await until(async () => (await apiStatus(T6)) === 'refunded' && (await apiStatus(T5)) === 'cancelled', 10000);
  check(13, !!ok13, 'em até 10 s: T6 refunded e T5 cancelled', `${((Date.now() - tCancel) / 1000).toFixed(1)}s`);
  const ed = await a.post(`/organizer/events/${E3}`, { form: evForm(E3name, 30, 5, '50,00') });
  const page13 = await a.get(`/organizer/events/${E3}`);
  check(13, ed.status === 409 && !/Salvar alterações/.test(page13.text), 'gestão de E3 não permite editar', `HTTP ${ed.status}`);
  // 14
  await sleep(Math.max(0, 45000 - (Date.now() - t5)));
  check(14, (await apiStatus(T5)) === 'cancelled', 'T5 continua cancelled após 45 s');
  const ci14 = await checkin(a, E3, C6);
  check(14, ci14 === 'Evento cancelado', 'C6 ⇒ Evento cancelado', ci14);
  const p14 = await panel(a, E3);
  check(14, p14.confirmed === '0' && p14.pending === '0' && p14.checkins === '0' && p14.available === '0' && p14.revenue === 'R$ 0,00' && p14.refunded === '1', 'painel E3 (0,0,0,0,R$ 0,00,1)', JSON.stringify(p14));
  // 15
  for (const n of ['E4', 'E5']) {
    const ev = await createEvent(a, `${n} ${suffix}`, 5, '10,00');
    const codes = await Promise.all(Array.from({ length: 30 }, (_, i) => api.buy(ev, '4000000000000001', `carga${i + 1}@example.com`).then((r) => r.status)));
    const c202 = codes.filter((c) => c === 202).length, c409 = codes.filter((c) => c === 409).length;
    check(15, c202 === 5 && c409 === 25, `${n}: 30 simultâneas ⇒ 5×202 e 25×409`, `${c202}×202 ${c409}×409`);
    const p15 = await until(async () => { const p = await panel(a, ev); return p.confirmed === '5' && p.available === '0' && p; }, 10000);
    check(15, !!p15, `${n}: painel Confirmados 5 e Vagas 0 em até 10 s`);
  }
  // 16
  const routes = [['GET', '/api/partner/events'], ['POST', `/api/partner/events/${E1}/purchases`], ['GET', `/api/partner/tickets/${T3}`]];
  for (const [m, p] of routes) for (const hdr of [{}, { 'X-Api-Key': 'errada' }]) {
    const r = await new Client().req(m, p, { headers: hdr, json: m === 'POST' ? { buyerEmail: 'a@b.co', cardNumber: '4000000000000001' } : undefined });
    check(16, r.status === 401 && r.json?.error === 'unauthorized', `${m} ${p.replace(/evt_\w+|tkt_\w+/, ':id')} ${hdr['X-Api-Key'] ? 'chave errada' : 'sem chave'} ⇒ 401`);
  }
  const r422 = await api.buy(E1, '123');
  check(16, r422.status === 422 && r422.json?.error === 'invalid_request', 'cardNumber "123" ⇒ 422 invalid_request');
  const r404 = await api.ticket('tkt_naoexiste');
  check(16, r404.status === 404 && r404.json?.error === 'ticket_not_found', 'ticket inexistente ⇒ 404 ticket_not_found');

  console.log(`\n${failures === 0 ? 'FLUXO OK' : `FLUXO FALHOU (${failures} verificação(ões))`} em ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
