'use strict';
// F01 — seed idempotente: dois organizadores e um participante.
const { hashPassword } = require('./auth');
const { newId, now } = require('./ids');

const SEED_USERS = [
  { name: 'Organizadora A', email: 'org.a@catraca.dev', password: 'catraca123', role: 'organizer' },
  { name: 'Organizador B', email: 'org.b@catraca.dev', password: 'catraca123', role: 'organizer' },
  { name: 'Participante Seed', email: 'participante@catraca.dev', password: 'catraca123', role: 'participant' },
];

function seed(db) {
  const ins = db.prepare(`INSERT INTO users (id, name, email, password_hash, role, created_at)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING`);
  let created = 0;
  for (const u of SEED_USERS) created += Number(ins.run(newId('usr'), u.name, u.email, hashPassword(u.password), u.role, now()).changes);
  return created;
}

module.exports = { seed, SEED_USERS };

if (require.main === module) {
  const path = require('node:path');
  const { openDb } = require('./db');
  const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
  const db = openDb(path.join(dataDir, 'catraca.db'));
  const n = seed(db);
  console.log(`[seed] ${n} conta(s) criada(s); ${SEED_USERS.length - n} já existia(m).`);
  db.close();
}
