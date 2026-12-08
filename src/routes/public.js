// Routes that do not need a PIN: plans list and the member's own card / QR.
const express = require('express');
const QRCode = require('qrcode');
const { PLANS } = require('../services/membership');
const { findMemberByCode } = require('../services/members');
const { httpError } = require('../middleware/common');
const { ctx } = require('./context');
const { getTimeZone } = require('../utils/dates');

const router = express.Router();

router.get('/health', (_req, res) => res.json({ ok: true }));

// Settings the browser needs (times are shown in the gym's time zone)
router.get('/config', (_req, res) => res.json({ timeZone: getTimeZone() }));

router.get('/plans', (_req, res) => res.json({ plans: Object.values(PLANS) }));

function loadCard(req) {
  const { db, today } = ctx(req);
  const member = findMemberByCode(db, req.params.code, today);
  if (!member) throw httpError(404, 'Member not found');
  return member;
}

// GET /api/card/GYM-0001 -> only what a member needs to see about themselves
router.get('/card/:code', (req, res) => {
  const m = loadCard(req);
  res.json({
    member_code: m.member_code,
    full_name: m.full_name,
    current_plan: m.current_plan,
    expiry_date: m.expiry_date,
    status: m.status,
    days_left: m.days_left,
  });
});

// GET /api/card/GYM-0001/qr.png -> QR image that encodes the member code
router.get('/card/:code/qr.png', async (req, res, next) => {
  try {
    const m = loadCard(req);
    const png = await QRCode.toBuffer(m.member_code, { width: 320, margin: 2 });
    res.type('png').set('Cache-Control', 'public, max-age=86400').send(png);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
