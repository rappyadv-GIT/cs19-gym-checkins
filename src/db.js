// SQLite database using sql.js (SQLite compiled to WebAssembly).
// No native build step is needed, so `npm install` works on any host,
// including Hostinger's Node.js hosting. Every write is saved to DB_PATH.
const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS members (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  member_code TEXT UNIQUE,
  full_name   TEXT NOT NULL,
  phone       TEXT,
  email       TEXT,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id   INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  plan        TEXT NOT NULL,
  amount      REAL NOT NULL,
  method      TEXT NOT NULL,
  start_date  TEXT NOT NULL,
  expiry_date TEXT NOT NULL,
  paid_at     TEXT NOT NULL,
  paid_date   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS checkins (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id     INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  checked_in_at TEXT NOT NULL,
  local_date    TEXT NOT NULL,
  local_hour    INTEGER NOT NULL,
  method        TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payments_member ON payments(member_id);
CREATE INDEX IF NOT EXISTS idx_checkins_member ON checkins(member_id);
CREATE INDEX IF NOT EXISTS idx_checkins_date ON checkins(local_date);
`;

function clean(params) {
  return params.map((p) => (p === undefined ? null : p));
}

async function createDatabase(filePath = ':memory:') {
  const SQL = await initSqlJs();
  const inMemory = !filePath || filePath === ':memory:';

  const raw = !inMemory && fs.existsSync(filePath)
    ? new SQL.Database(fs.readFileSync(filePath))
    : new SQL.Database();

  const pragmas = () => raw.run('PRAGMA foreign_keys = ON;');
  pragmas();
  raw.exec(SCHEMA);

  let txDepth = 0;

  function persist() {
    if (inMemory || txDepth > 0) return;
    fs.mkdirSync(path.dirname(path.resolve(filePath)), { recursive: true });
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, Buffer.from(raw.export()));
    fs.renameSync(tmp, filePath);
    pragmas(); // export() reopens the database and resets pragmas
  }

  function all(sql, params = []) {
    const stmt = raw.prepare(sql);
    try {
      stmt.bind(clean(params));
      const rows = [];
      while (stmt.step()) rows.push(stmt.getAsObject());
      return rows;
    } finally {
      stmt.free();
    }
  }

  function get(sql, params = []) {
    return all(sql, params)[0] || null;
  }

  function run(sql, params = []) {
    raw.run(sql, clean(params));
    const changes = raw.getRowsModified();
    const { id } = get('SELECT last_insert_rowid() AS id');
    persist();
    return { lastInsertRowid: id, changes };
  }

  // Runs fn inside BEGIN/COMMIT; rolls back if it throws.
  function transaction(fn) {
    raw.run('BEGIN');
    txDepth += 1;
    try {
      const result = fn();
      txDepth -= 1;
      raw.run('COMMIT');
      persist();
      return result;
    } catch (err) {
      txDepth -= 1;
      raw.run('ROLLBACK');
      throw err;
    }
  }

  return { all, get, run, transaction, close: () => raw.close(), raw };
}

module.exports = { createDatabase };
