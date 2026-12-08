const fs = require('fs');
const os = require('os');
const path = require('path');
const { createDatabase } = require('../src/db');
const { seedDemoData } = require('../scripts/seed');

test('data survives a restart when saved to a file', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-'));
  const file = path.join(dir, 'gym.sqlite');

  const first = await createDatabase(file);
  first.run('INSERT INTO members (full_name, created_at) VALUES (?, ?)', ['Saved Member', '2026-11-24T00:00:00Z']);
  first.close();

  const second = await createDatabase(file);
  expect(second.get('SELECT full_name FROM members').full_name).toBe('Saved Member');
  // foreign keys still enforced after a save
  expect(() => second.run('INSERT INTO payments (member_id, plan, amount, method, start_date, expiry_date, paid_at, paid_date) VALUES (99, "daily", 1, "cash", "x", "x", "x", "x")')).toThrow();
  second.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('transaction rolls back on error', async () => {
  const db = await createDatabase(':memory:');
  expect(() => db.transaction(() => {
    db.run('INSERT INTO members (full_name, created_at) VALUES (?, ?)', ['Temp', 'now']);
    throw new Error('boom');
  })).toThrow('boom');
  expect(db.get('SELECT COUNT(*) AS n FROM members').n).toBe(0);
  db.close();
});

test('demo seed creates members, payments and check-ins', async () => {
  const db = await createDatabase(':memory:');
  seedDemoData(db, new Date('2026-11-24T02:00:00Z'));
  expect(db.get('SELECT COUNT(*) AS n FROM members').n).toBe(20);
  expect(db.get('SELECT COUNT(*) AS n FROM payments').n).toBe(20);
  expect(db.get('SELECT COUNT(*) AS n FROM checkins').n).toBeGreaterThan(50);
  db.close();
});
