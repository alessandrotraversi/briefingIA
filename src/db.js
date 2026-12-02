'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

// Cada feature acrescenta suas migrações aqui (idempotentes).
const MIGRATIONS = [
  // F01 — contas e sessões
  `CREATE TABLE IF NOT EXISTS users (
     id TEXT PRIMARY KEY,
     name TEXT NOT NULL,
     email TEXT NOT NULL UNIQUE,
     password_hash TEXT NOT NULL,
     role TEXT NOT NULL CHECK (role IN ('participant','organizer')),
     created_at TEXT NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS sessions (
     id TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     created_at TEXT NOT NULL
   )`,
  // F02 — eventos
  `CREATE TABLE IF NOT EXISTS events (
     id TEXT PRIMARY KEY,
     organizer_id TEXT NOT NULL REFERENCES users(id),
     name TEXT NOT NULL,
     starts_at TEXT NOT NULL,
     venue TEXT NOT NULL,
     capacity INTEGER NOT NULL CHECK (capacity >= 1),
     price_cents INTEGER NOT NULL CHECK (price_cents > 0),
     status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','cancelled')),
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL,
     cancelled_at TEXT
   )`,
  `CREATE INDEX IF NOT EXISTS events_by_org ON events(organizer_id)`,
  // F03 — ingressos e fila de respostas do gateway
  `CREATE TABLE IF NOT EXISTS tickets (
     id TEXT PRIMARY KEY,
     code TEXT NOT NULL UNIQUE,
     event_id TEXT NOT NULL REFERENCES events(id),
     user_id TEXT REFERENCES users(id),
     buyer_email TEXT NOT NULL,
     channel TEXT NOT NULL CHECK (channel IN ('web','partner')),
     status TEXT NOT NULL CHECK (status IN ('pending','confirmed','declined','cancelled','refunded')),
     price_cents INTEGER NOT NULL CHECK (price_cents > 0),
     checked_in INTEGER NOT NULL DEFAULT 0,
     checked_in_at TEXT,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS tickets_by_event ON tickets(event_id, status)`,
  `CREATE INDEX IF NOT EXISTS tickets_by_user ON tickets(user_id)`,
  `CREATE TABLE IF NOT EXISTS payments (
     id TEXT PRIMARY KEY,
     ticket_id TEXT NOT NULL UNIQUE REFERENCES tickets(id),
     card_last4 TEXT NOT NULL,
     outcome TEXT NOT NULL CHECK (outcome IN ('approve','decline')),
     due_at INTEGER NOT NULL,
     processed_at TEXT
   )`,
  `CREATE INDEX IF NOT EXISTS payments_due ON payments(processed_at, due_at)`,
  // R07: última barreira no banco — ocupadas (pending+confirmed) nunca passam da lotação.
  `CREATE TRIGGER IF NOT EXISTS tickets_capacity_guard_ins BEFORE INSERT ON tickets
   WHEN NEW.status IN ('pending','confirmed')
   BEGIN
     SELECT RAISE(ABORT, 'sold_out')
     WHERE (SELECT COUNT(*) FROM tickets WHERE event_id = NEW.event_id AND status IN ('pending','confirmed'))
           >= (SELECT capacity FROM events WHERE id = NEW.event_id);
   END`,
  `CREATE TRIGGER IF NOT EXISTS tickets_capacity_guard_upd BEFORE UPDATE OF status ON tickets
   WHEN NEW.status IN ('pending','confirmed') AND OLD.status NOT IN ('pending','confirmed')
   BEGIN
     SELECT RAISE(ABORT, 'sold_out')
     WHERE (SELECT COUNT(*) FROM tickets WHERE event_id = NEW.event_id AND status IN ('pending','confirmed'))
           >= (SELECT capacity FROM events WHERE id = NEW.event_id);
   END`,
  // R03: lotação nunca menor que as vagas ocupadas.
  `CREATE TRIGGER IF NOT EXISTS events_capacity_guard BEFORE UPDATE OF capacity ON events
   WHEN NEW.capacity < (SELECT COUNT(*) FROM tickets WHERE event_id = NEW.id AND status IN ('pending','confirmed'))
   BEGIN
     SELECT RAISE(ABORT, 'capacity_below_occupied');
   END`,
];

function openDb(dbPath) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  for (const m of MIGRATIONS) db.exec(m);
  return db;
}

// Transação com lock de escrita adquirido no início (BEGIN IMMEDIATE).
function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch { /* já revertida */ }
    throw e;
  }
}

module.exports = { openDb, tx, MIGRATIONS };
