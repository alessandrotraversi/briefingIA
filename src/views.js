'use strict';
// Layout HTML, escape e formatação. Nenhum critério avalia design: HTML simples e semântico.

const STATUS_LABELS = {
  pending: 'pendente', confirmed: 'confirmado', declined: 'recusado', cancelled: 'cancelado', refunded: 'estornado',
};
const EVENT_STATUS_LABELS = { draft: 'Rascunho', published: 'Publicado', cancelled: 'Cancelado' };
const TZ_OFFSET = '-03:00'; // America/Sao_Paulo (sem horário de verão desde 2019)
const TZ_OFFSET_MS = -3 * 3600 * 1000;

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function money(cents) {
  const v = (Number(cents) || 0) / 100;
  const [i, d] = v.toFixed(2).split('.');
  return 'R$ ' + i.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + d;
}

// ISO UTC -> "2026-12-05T21:00:00-03:00"
function isoLocal(isoUtc) {
  const t = new Date(new Date(isoUtc).getTime() + TZ_OFFSET_MS);
  return t.toISOString().slice(0, 19) + TZ_OFFSET;
}
// ISO UTC -> valor para <input type="datetime-local">
function inputLocal(isoUtc) { return isoLocal(isoUtc).slice(0, 16); }
// ISO UTC -> "05/12/2026 21:00"
function dateBR(isoUtc) {
  const s = isoLocal(isoUtc);
  return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)} ${s.slice(11, 16)}`;
}
// "2026-12-05T21:00" (horário de Brasília) ou ISO com offset -> ISO UTC; null se inválido
function parseLocalDateTime(input) {
  const s = String(input || '').trim();
  if (!s) return null;
  let d;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s)) d = new Date(s + (s.length === 16 ? ':00' : '') + TZ_OFFSET);
  else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(s)) d = new Date(s);
  else return null;
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function layout(req, title, body, { status } = {}) {
  const u = req && req.user;
  const nav = [
    '<a href="/">Vitrine</a>',
    u && u.role === 'participant' ? '<a href="/my-tickets">Meus ingressos</a>' : '',
    u && u.role === 'organizer' ? '<a href="/organizer">Área do organizador</a>' : '',
    u ? `<span class="who">Olá, ${esc(u.name)}</span> <form method="post" action="/logout" class="inline"><button type="submit">Sair</button></form>`
      : '<a href="/login">Entrar</a> <a href="/signup">Criar conta</a>',
  ].filter(Boolean).join(' · ');
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Catraca</title>
<style>
body{font-family:system-ui,sans-serif;max-width:860px;margin:0 auto;padding:1rem;line-height:1.4}
header{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #ccc;margin-bottom:1rem;flex-wrap:wrap;gap:.5rem}
.inline{display:inline}.error{color:#b00020;font-weight:600}.notice{color:#0a6b2d;font-weight:600}
.soldout{color:#b00020;font-weight:700}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ddd;padding:.35rem;text-align:left}
label{display:block;margin:.4rem 0}input{padding:.25rem}.panel{display:grid;grid-template-columns:max-content auto;gap:.2rem 1rem}
section{border:1px solid #eee;padding:.75rem;margin:.75rem 0;border-radius:6px}
</style></head>
<body><header><strong><a href="/">🎟️ Catraca</a></strong><nav>${nav}</nav></header>
<main>${body}</main></body></html>`;
}

module.exports = { STATUS_LABELS, EVENT_STATUS_LABELS, TZ_OFFSET, esc, money, isoLocal, inputLocal, dateBR, parseLocalDateTime, layout };
