const express = require('express');
const { requireRole } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { httpError } = require('../middleware/common');
const { canCheckIn } = require('../services/membership');
const { findMemberByCode } = require('../services/members');
const { isValidDateStr } = require('../utils/dates');
const { ctx } = require('./context');

const router = express.Router();

// Scanning the same QR twice within this window does not count twice.
const DUPLICATE_WINDOW_MINUTES = 30;

// POST /api/checkins { code: "GYM-0001" | "1", method: "manual" | "qr" }
router.post(
  '/',
  requireRole('staff'),
  validateBody({
    code: { type: 'string', required: true, max: 200, label: 'Member ID' },
    method: { type: 'string', enum: ['manual', 'qr'], label: 'Method' },
  }),
  (req, res) => {
    const { db, now, today, hour } = ctx(req);
    const member = findMemberByCode(db, req.valid.code, today);
    if (!member) throw httpError(404, `No member found for "${req.valid.code}"`);

    if (!canCheckIn(member.status)) {
      const reason = member.status === 'none'
        ? 'This member has no paid plan yet.'
        : `Membership expired on ${member.expiry_date}. Please renew before entering.`;
      return res.status(403).json({ allowed: false, alert: reason, member });
    }

    const since = new Date(now.getTime() - DUPLICATE_WINDOW_MINUTES * 60 * 1000).toISOString();
    const recent = db.get(
      'SELECT * FROM checkins WHERE member_id = ? AND checked_in_at >= ? ORDER BY checked_in_at DESC LIMIT 1',
      [member.id, since],
    );
    if (recent) {
      return res.status(200).json({
        allowed: true,
        duplicate: true,
        message: `${member.full_name} already checked in at ${recent.checked_in_at}.`,
        member,
        checkin: recent,
      });
    }

    const { lastInsertRowid } = db.run(
      'INSERT INTO checkins (member_id, checked_in_at, local_date, local_hour, method) VALUES (?, ?, ?, ?, ?)',
      [member.id, now.toISOString(), today, hour, req.valid.method || 'manual'],
    );
    const checkin = db.get('SELECT * FROM checkins WHERE id = ?', [lastInsertRowid]);

    const warning = member.status === 'expiring'
      ? `Membership ends in ${member.days_left} day(s) on ${member.expiry_date}. Remind the member to renew.`
      : null;
    return res.status(201).json({ allowed: true, duplicate: false, warning, member, checkin });
  },
);

// GET /api/checkins?date=2026-11-24
router.get('/', requireRole('staff'), (req, res) => {
  const { db, today } = ctx(req);
  const date = req.query.date || today;
  if (!isValidDateStr(date)) throw httpError(400, 'Date must look like YYYY-MM-DD');
  const checkins = db.all(
    `SELECT c.*, m.full_name, m.member_code
       FROM checkins c JOIN members m ON m.id = c.member_id
      WHERE c.local_date = ?
      ORDER BY c.checked_in_at DESC`,
    [date],
  );
  res.json({ date, count: checkins.length, checkins });
});

module.exports = router;
