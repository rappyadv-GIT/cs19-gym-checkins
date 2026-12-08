const express = require('express');
const { requireRole } = require('../middleware/auth');
const { httpError } = require('../middleware/common');
const { isValidDateStr, startOfMonth } = require('../utils/dates');
const { ctx } = require('./context');

const router = express.Router();

// GET /api/payments?from=2026-11-01&to=2026-11-30   (owner only)
router.get('/', requireRole('owner'), (req, res) => {
  const { db, today } = ctx(req);
  const from = req.query.from || startOfMonth(today);
  const to = req.query.to || today;
  if (!isValidDateStr(from) || !isValidDateStr(to)) throw httpError(400, 'Dates must look like YYYY-MM-DD');
  if (from > to) throw httpError(400, '"from" must be on or before "to"');

  const payments = db.all(
    `SELECT p.*, m.full_name, m.member_code
       FROM payments p JOIN members m ON m.id = p.member_id
      WHERE p.paid_date BETWEEN ? AND ?
      ORDER BY p.paid_at DESC`,
    [from, to],
  );
  const total = payments.reduce((sum, p) => sum + p.amount, 0);
  const byPlan = payments.reduce((acc, p) => {
    acc[p.plan] = (acc[p.plan] || 0) + p.amount;
    return acc;
  }, {});
  res.json({ from, to, count: payments.length, total, byPlan, payments });
});

module.exports = router;
