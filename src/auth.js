'use strict';
// F01 — contas, sessões e guards de papel.
const crypto = require('node:crypto');
const { html, redirect } = require('./http');
const { layout, esc } = require('./views');
const { newId, now } = require('./ids');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(pw), salt, 32);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}
function verifyPassword(pw, stored) {
  const [, saltHex, hashHex] = String(stored).split('$');
  if (!saltHex || !hashHex) return false;
  const hash = crypto.scryptSync(String(pw), Buffer.from(saltHex, 'hex'), 32);
  return crypto.timingSafeEqual(hash, Buffer.from(hashHex, 'hex'));
}

function createSession(db, userId) {
  const sid = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (id, user_id, created_at) VALUES (?, ?, ?)').run(sid, userId, now());
  return `sid=${sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000`;
}

function loadUser(db, cookies) {
  if (!cookies.sid) return null;
  return db.prepare(`SELECT u.id, u.name, u.email, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`).get(cookies.sid) || null;
}

function forbidden(req, res, msg) {
  html(res, 403, layout(req, 'Acesso restrito', `<h1>Acesso restrito</h1><p class="error">${esc(msg)}</p>`));
}
// Guards: retornam true se a requisição pode seguir; senão já responderam (sem dados do recurso).
function requireOrganizer(req, res) {
  if (!req.user) { redirect(res, '/login?next=' + encodeURIComponent(req.path)); return false; }
  if (req.user.role !== 'organizer') { forbidden(req, res, 'Acesso restrito a organizadores.'); return false; }
  return true;
}
function requireParticipant(req, res) {
  if (!req.user) { redirect(res, '/login?next=' + encodeURIComponent(req.path)); return false; }
  if (req.user.role !== 'participant') { forbidden(req, res, 'Acesso restrito a participantes.'); return false; }
  return true;
}

function safeNext(n) { return typeof n === 'string' && n.startsWith('/') && !n.startsWith('//') ? n : null; }

function signupPage(req, { error = '', values = {} } = {}) {
  return layout(req, 'Criar conta', `<h1>Criar conta de participante</h1>
${error ? `<p class="error">${esc(error)}</p>` : ''}
<form method="post" action="/signup">
<label>Nome <input name="name" required value="${esc(values.name)}"></label>
<label>E-mail <input name="email" type="email" required value="${esc(values.email)}"></label>
<label>Senha <input name="password" type="password" required minlength="6"></label>
<button type="submit">Criar conta</button></form>`);
}
function loginPage(req, { error = '', values = {}, next = '' } = {}) {
  return layout(req, 'Entrar', `<h1>Entrar</h1>
${error ? `<p class="error">${esc(error)}</p>` : ''}
<form method="post" action="/login">
<input type="hidden" name="next" value="${esc(next)}">
<label>E-mail <input name="email" type="email" required value="${esc(values.email)}"></label>
<label>Senha <input name="password" type="password" required></label>
<button type="submit">Entrar</button></form>
<p>Não tem conta? <a href="/signup">Criar conta</a></p>`);
}

function register(app) {
  const { router, db } = app;

  router.get('/signup', (req, res) => html(res, 200, signupPage(req)));
  router.post('/signup', (req, res) => {
    const name = String(req.body.form.name || '').trim();
    const email = String(req.body.form.email || '').trim().toLowerCase();
    const password = String(req.body.form.password || '');
    const values = { name, email };
    if (!name) return html(res, 422, signupPage(req, { error: 'Informe o nome.', values }));
    if (!EMAIL_RE.test(email)) return html(res, 422, signupPage(req, { error: 'E-mail inválido.', values }));
    if (password.length < 6) return html(res, 422, signupPage(req, { error: 'A senha precisa ter pelo menos 6 caracteres.', values }));
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
      return html(res, 422, signupPage(req, { error: 'E-mail já cadastrado.', values }));
    }
    const id = newId('usr');
    db.prepare('INSERT INTO users (id, name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, name, email, hashPassword(password), 'participant', now());
    redirect(res, '/', { 'Set-Cookie': createSession(db, id) });
  });

  router.get('/login', (req, res) => html(res, 200, loginPage(req, { next: safeNext(req.query.get('next')) || '' })));
  router.post('/login', (req, res) => {
    const email = String(req.body.form.email || '').trim().toLowerCase();
    const password = String(req.body.form.password || '');
    const next = safeNext(req.body.form.next);
    const u = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!u || !verifyPassword(password, u.password_hash)) {
      return html(res, 401, loginPage(req, { error: 'E-mail ou senha inválidos.', values: { email }, next: next || '' }));
    }
    const dest = next || (u.role === 'organizer' ? '/organizer' : '/');
    redirect(res, dest, { 'Set-Cookie': createSession(db, u.id) });
  });

  // Placeholder da área do organizador (F02 substitui pela lista de eventos).
  router.get('/organizer', (req, res) => {
    if (!requireOrganizer(req, res)) return;
    html(res, 200, layout(req, 'Área do organizador', '<h1>Área do organizador</h1>'));
  });

  // "Meus ingressos": a rota e o guard são da fundação; o conteúdo é provido por F03 (app.renderMyTickets).
  router.get('/my-tickets', (req, res) => {
    if (!requireParticipant(req, res)) return;
    if (app.renderMyTickets) return app.renderMyTickets(req, res);
    html(res, 200, layout(req, 'Meus ingressos', '<h1>Meus ingressos</h1><p>Você ainda não comprou ingressos.</p>'));
  });

  router.post('/logout', (req, res) => {
    if (req.cookies.sid) db.prepare('DELETE FROM sessions WHERE id = ?').run(req.cookies.sid);
    redirect(res, '/', { 'Set-Cookie': 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' });
  });
}

module.exports = { register, hashPassword, verifyPassword, loadUser, requireOrganizer, requireParticipant, forbidden, EMAIL_RE };
