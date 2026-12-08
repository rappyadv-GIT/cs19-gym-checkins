// Recording a payment = buying/renewing a plan and computing its dates.
const { getPlan, computeExpiry, computeRenewalStart } = require('./membership');
const { localParts } = require('../utils/dates');

function currentExpiry(db, memberId) {
  const row = db.get('SELECT MAX(expiry_date) AS expiry FROM payments WHERE member_id = ?', [memberId]);
  return row ? row.expiry : null;
}

function recordPayment(db, memberId, { plan, amount, method }, now) {
  const planInfo = getPlan(plan);
  const todayStr = localParts(now).date;
  const startDate = computeRenewalStart(currentExpiry(db, memberId), todayStr);
  const expiryDate = computeExpiry(startDate, plan);
  const finalAmount = amount === undefined ? planInfo.price : amount;

  const { lastInsertRowid } = db.run(
    `INSERT INTO payments (member_id, plan, amount, method, start_date, expiry_date, paid_at, paid_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [memberId, plan, finalAmount, method || 'cash', startDate, expiryDate, now.toISOString(), todayStr],
  );
  return db.get('SELECT * FROM payments WHERE id = ?', [lastInsertRowid]);
}

module.exports = { recordPayment, currentExpiry };
