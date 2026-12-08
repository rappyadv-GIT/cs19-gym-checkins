const express = require('express');
const { requireRole } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { httpError } = require('../middleware/common');
const { PLANS } = require('../services/membership');
const { listMembers, getMemberById, createMember } = require('../services/members');
const { recordPayment } = require('../services/payments');
const { ctx } = require('./context');

const router = express.Router();
const PLAN_CODES = Object.keys(PLANS);
const METHODS = ['cash', 'gcash', 'card', 'bank'];

const memberFields = {
  full_name: { type: 'string', required: true, min: 2, max: 100, label: 'Full name' },
  phone: {
    type: 'string', max: 20, label: 'Phone',
    pattern: /^[0-9+\-\s()]{7,20}$/, patternMessage: 'Phone number is not valid',
  },
  email: {
    type: 'string', max: 100, label: 'Email',
    pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, patternMessage: 'Email address is not valid',
  },
};

const paymentFields = {
  plan: { type: 'string', required: true, enum: PLAN_CODES, label: 'Plan' },
  amount: { type: 'number', min: 0, label: 'Amount' },
  method: { type: 'string', enum: METHODS, label: 'Payment method' },
};

function loadMember(req) {
  const { db, today } = ctx(req);
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) throw httpError(400, 'Member ID must be a positive number');
  const member = getMemberById(db, id, today);
  if (!member) throw httpError(404, 'Member not found');
  return member;
}

// GET /api/members?q=juan&status=expired
router.get('/', requireRole('staff'), (req, res) => {
  const { db, today } = ctx(req);
  const members = listMembers(db, today, { q: req.query.q, status: req.query.status });
  res.json({ count: members.length, members });
});

// GET /api/members/:id  (with payment and check-in history)
router.get('/:id', requireRole('staff'), (req, res) => {
  const member = loadMember(req);
  const { db } = ctx(req);
  const payments = db.all('SELECT * FROM payments WHERE member_id = ? ORDER BY id DESC', [member.id]);
  const checkins = db.all(
    'SELECT * FROM checkins WHERE member_id = ? ORDER BY checked_in_at DESC LIMIT 20',
    [member.id],
  );
  res.json({ member, payments, checkins });
});

// POST /api/members  { full_name, phone, email, plan?, amount?, method? }
// Registers a member and (optionally) records the first payment in one step.
router.post(
  '/',
  requireRole('staff'),
  validateBody({ ...memberFields, ...paymentFields, plan: { ...paymentFields.plan, required: false } }),
  (req, res) => {
    const { db, now, today } = ctx(req);
    const v = req.valid;
    const result = db.transaction(() => {
      const id = createMember(db, v, now.toISOString());
      const payment = v.plan ? recordPayment(db, id, v, now) : null;
      return { id, payment };
    });
    res.status(201).json({ member: getMemberById(db, result.id, today), payment: result.payment });
  },
);

// PUT /api/members/:id  { full_name, phone, email }
router.put('/:id', requireRole('staff'), validateBody(memberFields), (req, res) => {
  const member = loadMember(req);
  const { db, today } = ctx(req);
  const v = req.valid;
  db.run('UPDATE members SET full_name = ?, phone = ?, email = ? WHERE id = ?', [
    v.full_name, v.phone, v.email, member.id,
  ]);
  res.json({ member: getMemberById(db, member.id, today) });
});

// DELETE /api/members/:id  (owner only; removes payments and check-ins too)
router.delete('/:id', requireRole('owner'), (req, res) => {
  const member = loadMember(req);
  const { db } = ctx(req);
  db.run('DELETE FROM members WHERE id = ?', [member.id]);
  res.json({ deleted: true, id: member.id });
});

// POST /api/members/:id/payments  { plan, amount?, method? }  -> renew
router.post('/:id/payments', requireRole('staff'), validateBody(paymentFields), (req, res) => {
  const member = loadMember(req);
  const { db, now, today } = ctx(req);
  const payment = recordPayment(db, member.id, req.valid, now);
  res.status(201).json({ payment, member: getMemberById(db, member.id, today) });
});

module.exports = router;
