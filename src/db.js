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
