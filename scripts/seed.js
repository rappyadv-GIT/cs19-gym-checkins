// Demo data: members with different plans/statuses and 30 days of check-ins.
//   npm run seed            -> fills an empty database
//   npm run seed -- --force -> wipes everything first
const path = require('path');
const { computeExpiry, PLANS, formatMemberCode } = require('../src/services/membership');
const { addDays, localParts, today: todayOf } = require('../src/utils/dates');

const NAMES = [
  'Juan Dela Cruz', 'Maria Santos', 'Jose Reyes', 'Ana Garcia', 'Mark Bautista',
  'Kristine Mendoza', 'Paolo Villanueva', 'Bea Ramos', 'Carlo Aquino', 'Jasmine Torres',
  'Miguel Flores', 'Angelica Cruz', 'Rafael Navarro', 'Patricia Lim', 'Kevin Castillo',
  'Nicole Soriano', 'Adrian Pascual', 'Camille Domingo', 'Joshua Manalo', 'Erika Valdez',
];

// Morning and after-work rush, quiet at midday.
const HOUR_WEIGHTS = {
  5: 2, 6: 6, 7: 8, 8: 5, 9: 3, 10: 2, 11: 1, 12: 2, 13: 1, 14: 1,
  15: 2, 16: 4, 17: 8, 18: 10, 19: 7, 20: 4, 21: 2,
};

function pickHour(rand) {
  const entries = Object.entries(HOUR_WEIGHTS);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [hour, w] of entries) {
    r -= w;
    if (r <= 0) return Number(hour);
  }
  return 18;
}

// Small deterministic random generator so the demo looks the same each time
function makeRandom(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

// Converts a local date + hour in Asia/Manila (UTC+8) to an ISO timestamp.
function isoFor(dateStr, hour, minute) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCHours(hour - 8, minute);
  return d.toISOString();
}

function seedDemoData(db, now = new Date()) {
  const rand = makeRandom(42);
  const today = todayOf(now);
  const currentHour = localParts(now).hour;

  db.transaction(() => {
    NAMES.forEach((name, i) => {
      // Spread start dates so we get active, expiring and expired members.
      let plan = 'monthly';
      if (i % 5 === 0) plan = 'annual';
      if (i % 7 === 3) plan = 'daily';
      const startOffset = plan === 'annual' ? -(30 + i * 9) : -(i * 3 + 1);
      const start = addDays(today, startOffset);
      const expiry = computeExpiry(start, plan);
      const phone = `09${String(170000000 + i * 1234567).slice(0, 9)}`;
      const email = `${name.split(' ')[0].toLowerCase()}${i + 1}@example.com`;

      const { lastInsertRowid: id } = db.run(
        'INSERT INTO members (full_name, phone, email, created_at) VALUES (?, ?, ?, ?)',
        [name, phone, email, isoFor(start, 9, 0)],
      );
      db.run('UPDATE members SET member_code = ? WHERE id = ?', [formatMemberCode(id), id]);
      db.run(
        `INSERT INTO payments (member_id, plan, amount, method, start_date, expiry_date, paid_at, paid_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, plan, PLANS[plan].price, i % 3 === 0 ? 'gcash' : 'cash', start, expiry, isoFor(start, 9, 0), start],
      );

      // Check-ins while the membership was valid (up to today)
      for (let d = start; d <= expiry && d <= today; d = addDays(d, 1)) {
        if (rand() < 0.55) {
          const hour = pickHour(rand);
          const minute = Math.floor(rand() * 60);
          if (d === today && hour > currentHour) continue; // no check-ins in the future
          db.run(
            'INSERT INTO checkins (member_id, checked_in_at, local_date, local_hour, method) VALUES (?, ?, ?, ?, ?)',
            [id, isoFor(d, hour, minute), d, hour, rand() < 0.6 ? 'qr' : 'manual'],
          );
        }
      }
    });
  });
}

async function cli() {
  require('dotenv').config();
  const { createDatabase } = require('../src/db');
  const dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'gym.sqlite');
  const db = await createDatabase(dbPath);
  const { count } = db.get('SELECT COUNT(*) AS count FROM members');

  if (count > 0 && !process.argv.includes('--force')) {
    console.log(`Database already has ${count} members. Use "npm run seed -- --force" to wipe and reseed.`);
    return;
  }
  db.transaction(() => {
    db.run('DELETE FROM checkins');
    db.run('DELETE FROM payments');
    db.run('DELETE FROM members');
    db.run("DELETE FROM sqlite_sequence WHERE name IN ('members','payments','checkins')");
  });
  seedDemoData(db);
  const { n } = db.get('SELECT COUNT(*) AS n FROM checkins');
  console.log(`Seeded ${NAMES.length} members and ${n} check-ins into ${dbPath}`);
}

if (require.main === module) {
  cli().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { seedDemoData };
