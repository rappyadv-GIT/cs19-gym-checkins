// Business rules for plans, expiry dates and membership status.
const { addDays, addMonths, diffDays } = require('../utils/dates');

// Plans are plain objects: price in PHP and how long they last.
const PLANS = Object.freeze({
  daily: Object.freeze({ code: 'daily', name: 'Daily Pass', price: 100, duration: { days: 1 } }),
  monthly: Object.freeze({ code: 'monthly', name: 'Monthly', price: 1200, duration: { months: 1 } }),
  annual: Object.freeze({ code: 'annual', name: 'Annual', price: 12000, duration: { months: 12 } }),
});

const EXPIRING_SOON_DAYS = 3;

function getPlan(code) {
  return Object.prototype.hasOwnProperty.call(PLANS, code) ? PLANS[code] : null;
}

// Last valid day (inclusive) of a plan that starts on startDate.
//   daily   2026-03-10 -> 2026-03-10
//   monthly 2026-03-10 -> 2026-04-09
//   monthly 2026-01-31 -> 2026-02-28 (short month: ends on its last day)
//   annual  2026-03-10 -> 2027-03-09
function computeExpiry(startDate, planCode) {
  const plan = getPlan(planCode);
  if (!plan) throw new Error(`Unknown plan: ${planCode}`);

  if (plan.duration.days) {
    return addDays(startDate, plan.duration.days - 1);
  }
  const { date, clamped } = addMonths(startDate, plan.duration.months);
  return clamped ? date : addDays(date, -1);
}

// A renewal paid while still active starts the day after the current expiry,
// so the member never loses days. Otherwise it starts today.
function computeRenewalStart(currentExpiry, todayStr) {
  if (currentExpiry && currentExpiry >= todayStr) {
    return addDays(currentExpiry, 1);
  }
  return todayStr;
}

function getStatus(expiryDate, todayStr) {
  if (!expiryDate) return { status: 'none', daysLeft: null };
  const daysLeft = diffDays(todayStr, expiryDate);
  if (daysLeft < 0) return { status: 'expired', daysLeft };
  if (daysLeft <= EXPIRING_SOON_DAYS) return { status: 'expiring', daysLeft };
  return { status: 'active', daysLeft };
}

function canCheckIn(status) {
  return status === 'active' || status === 'expiring';
}

function formatMemberCode(id) {
  return `GYM-${String(id).padStart(4, '0')}`;
}

module.exports = {
  PLANS,
  EXPIRING_SOON_DAYS,
  getPlan,
  computeExpiry,
  computeRenewalStart,
  getStatus,
  canCheckIn,
  formatMemberCode,
};
