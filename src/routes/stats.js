const express = require('express');
const { requireRole } = require('../middleware/auth');
const { httpError } = require('../middleware/common');
const { listMembers } = require('../services/members');
const { addDays, startOfMonth } = require('../utils/dates');
const { ctx } = require('./context');

const router = express.Router();

function hourLabel(h) {
  const suffix = h < 12 ? 'AM' : 'PM';
  const twelve = h % 12 === 0 ? 12 : h % 12;
  return `${twelve} ${suffix}`;
}

// GET /api/stats/summary
router.get('/summary', requireRole('staff'), (req, res) => {
  const { db, today } = ctx(req);
  const members = listMembers(db, today);
  const counts = { active: 0, expiring: 0, expired: 0, none: 0 };
  members.forEach((m) => { counts[m.status] += 1; });

  const { n: checkinsToday } = db.get('SELECT COUNT(*) AS n FROM checkins WHERE local_date = ?', [today]);
  const summary = { today, totalMembers: members.length, ...counts, checkinsToday };

  if (req.role === 'owner') {
    const { total } = db.get(
      'SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE paid_date BETWEEN ? AND ?',
      [startOfMonth(today), today],
    );
    summary.revenueThisMonth = total;
  }
  res.json(summary);
});

// GET /api/stats/alerts -> expired and soon-to-expire members
router.get('/alerts', requireRole('staff'), (req, res) => {
  const { db, today } = ctx(req);
  const members = listMembers(db, today);
  const expired = members
    .filter((m) => m.status === 'expired')
    .sort((a, b) => (a.expiry_date < b.expiry_date ? 1 : -1));
  const expiring = members
    .filter((m) => m.status === 'expiring')
    .sort((a, b) => a.days_left - b.days_left);
  res.json({ today, expired, expiring });
});

// GET /api/stats/peak-hours?days=30
router.get('/peak-hours', requireRole('staff'), (req, res) => {
  const { db, today } = ctx(req);
  const days = req.query.days === undefined ? 30 : Number(req.query.days);
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    throw httpError(400, 'days must be a whole number from 1 to 365');
  }
  const from = addDays(today, -(days - 1));

  const totals = new Array(24).fill(0);
  const todayCounts = new Array(24).fill(0);

  db.all(
    'SELECT local_hour AS hour, COUNT(*) AS n FROM checkins WHERE local_date BETWEEN ? AND ? GROUP BY local_hour',
    [from, today],
  ).forEach((r) => { totals[r.hour] = r.n; });

  db.all(
    'SELECT local_hour AS hour, COUNT(*) AS n FROM checkins WHERE local_date = ? GROUP BY local_hour',
    [today],
  ).forEach((r) => { todayCounts[r.hour] = r.n; });

  const averages = totals.map((n) => Math.round((n / days) * 10) / 10);
  const max = Math.max(...totals);
  const peakHour = max > 0 ? totals.indexOf(max) : null;

  res.json({
    from,
    to: today,
    days,
    labels: totals.map((_, h) => hourLabel(h)),
    totals,
    averages,
    today: todayCounts,
    peakHour,
    peakLabel: peakHour === null ? null : `${hourLabel(peakHour)} - ${hourLabel((peakHour + 1) % 24)}`,
  });
});

module.exports = router;
