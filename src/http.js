'use strict';
// Roteador mínimo, parsing de corpo e helpers de resposta (sem dependências).

const MAX_BODY = 100 * 1024;

class Router {
  constructor() { this.routes = []; }
  add(method, pattern, handler) {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/\/:([a-zA-Z]+)/g, (_, k) => { keys.push(k); return '/([^/]+)'; }) + '/?$');
    this.routes.push({ method, re, keys, handler, pattern });
  }
  get(p, h) { this.add('GET', p, h); }
  post(p, h) { this.add('POST', p, h); }
  match(method, path) {
    for (const r of this.routes) {
      if (r.method !== method) continue;
      const m = r.re.exec(path);
      if (m) {
        const params = {};
        r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
        return { handler: r.handler, params };
      }
    }
    return null;
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('body too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function parseBody(req) {
  if (req.method !== 'POST') return { raw: '', form: {}, json: undefined, jsonError: false };
  const raw = await readBody(req);
  const ct = String(req.headers['content-type'] || '');
  let form = {}; let json; let jsonError = false;
  if (ct.includes('application/json')) {
    try { json = JSON.parse(raw); } catch { jsonError = true; }
  } else if (ct.includes('application/x-www-form-urlencoded')) {
    form = Object.fromEntries(new URLSearchParams(raw));
  } else if (raw.trim().startsWith('{')) {
    try { json = JSON.parse(raw); } catch { jsonError = true; }
  } else if (raw) {
    form = Object.fromEntries(new URLSearchParams(raw));
  }
  return { raw, form, json, jsonError };
}

function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

function send(res, status, body, headers = {}) {
  if (res.headersSent) return;
  res.writeHead(status, headers);
  res.end(body);
}
const html = (res, status, body, headers = {}) => send(res, status, body, { 'Content-Type': 'text/html; charset=utf-8', ...headers });
const json = (res, status, obj) => send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8' });
const redirect = (res, location, headers = {}) => send(res, 302, '', { Location: location, ...headers });

module.exports = { Router, parseBody, parseCookies, send, html, json, redirect };
