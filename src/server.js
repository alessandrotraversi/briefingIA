'use strict';
const http = require('node:http');
const path = require('node:path');
const { Router, parseBody, parseCookies, html, json } = require('./http');
const { layout, esc } = require('./views');
const { openDb } = require('./db');
const { loadUser } = require('./auth');
const { seed } = require('./seed');

// Módulos de feature, na ordem das waves. Cada um exporta register(app).
const FEATURES = [
  require('./auth'), // F01
  require('./events'), // F02
  require('./tickets'), // F03
  require('./partner-api'), // F04
  require('./checkin'), // F05
  require('./cancel'), // F06
  require('./panel'), // F07
];

function createApp(opts = {}) {
  const dataDir = opts.dataDir || process.env.DATA_DIR || path.join(__dirname, '..', 'data');
  const db = openDb(opts.dbPath || path.join(dataDir, 'catraca.db'));
  const app = {
    db,
    router: new Router(),
    config: {
      partnerApiKey: opts.partnerApiKey || process.env.PARTNER_API_KEY || 'catraca-parceiro-dev-key',
      gatewayDelayScale: Number(opts.gatewayDelayScale ?? process.env.GATEWAY_DELAY_SCALE ?? 1),
      gateway: 'simulated',
    },
    slots: { actions: [], panel: [], checkin: [], buy: [] },
    seats: () => ({ occupied: 0, available: 0 }),
    onClose: [],
  };
  for (const f of FEATURES) f.register(app);
  if (opts.seed !== false) seed(db);

  app.router.get('/health', (req, res) => json(res, 200, { ok: true, gateway: app.config.gateway }));

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      req.path = url.pathname;
      req.query = url.searchParams;
      req.cookies = parseCookies(req.headers.cookie);
      req.user = loadUser(db, req.cookies);
      req.body = await parseBody(req);
      const m = app.router.match(req.method, req.path);
      if (!m) {
        if (req.path.startsWith('/api/')) return json(res, 404, { error: 'not_found' });
        return html(res, 404, layout(req, 'Não encontrado', '<h1>Página não encontrada</h1>'));
      }
      req.params = m.params;
      await m.handler(req, res);
    } catch (e) {
      console.error(e);
      if (String(req.url).startsWith('/api/')) return json(res, e.status || 500, { error: 'internal_error' });
      html(res, e.status || 500, layout(req, 'Erro', `<h1>Erro</h1><p class="error">${esc(e.message)}</p>`));
    }
  });
  app.server = server;
  app.listen = (port, host) => new Promise((resolve) => server.listen(port, host, () => resolve(server.address().port)));
  app.close = () => new Promise((resolve) => {
    for (const fn of app.onClose) fn();
    server.closeAllConnections?.();
    server.close(() => { try { db.close(); } catch { /* fechado */ } resolve(); });
  });
  return app;
}

module.exports = { createApp };

if (require.main === module) {
  const app = createApp();
  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0').then((p) => console.log(`[catraca] ouvindo em http://localhost:${p} (gateway ${app.config.gateway}, escala ${app.config.gatewayDelayScale})`));
  const stop = () => app.close().then(() => process.exit(0));
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
